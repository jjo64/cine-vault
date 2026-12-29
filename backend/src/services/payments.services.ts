/**
 * @file payments.services.ts
 * @description Capa de servicios para la gestión de monetización y suscripciones mediante Stripe.
 * Implementa el flujo de pagos (Checkout), gestión de suscripciones (Billing Portal),
 * procesamiento de orquestación de webhooks para sincronización de estados y
 * lógica de idempotencia mediante Redis.
 */

import "dotenv/config"
import Stripe from "stripe"
import { NotFoundError, ValidationError } from "../errors/AppErrors.js"
import { handleRedisError, isRedisReady, redis } from "../lib/redis.js"
import { prisma } from "../lib/prisma.js"
import { paymentsRepository } from "../repositories/PaymentsRepository.js"

// --- Configuración e Inicialización de Stripe ---

export const stripe = new Stripe(
  process.env.STRIPE_SECRET_KEY?.trim() || "sk_test_not_configured"
)

/**
 * Tabla de equivalencia de planes comerciales con identificadores de Stripe.
 */
const IDS_PRECIOS = {
  vip: process.env.STRIPE_PRICE_VIP as string,
  pro: process.env.STRIPE_PRICE_PRO as string,
}

// --- Funciones de Utilidad Interna ---

/**
 * Mapea los estados de suscripción de Stripe a los estados internos del dominio de CineVault.
 */
export const mapStripeStatus = (
  status: Stripe.Subscription.Status
): "active" | "cancelled" | "expired" => {
  if (status === "canceled") return "cancelled"
  if (
    status === "unpaid" ||
    status === "past_due" ||
    status === "incomplete_expired"
  )
    return "expired"
  return "active"
}

// --- Servicios Principales ---

/**
 * Genera una sesión de Stripe Checkout para iniciar una nueva suscripción.
 *
 * @param userId ID del usuario que realiza la compra.
 * @param plan Identificador del nivel de suscripción deseado ('pro' o 'vip').
 * @returns URL de redirección a la pasarela segura de Stripe.
 */
export async function createCheckoutSessionService(
  userId: number,
  plan: string
): Promise<string> {
  if (!IDS_PRECIOS[plan as keyof typeof IDS_PRECIOS]) {
    throw new ValidationError("Plan inválido")
  }

  const usuario = await paymentsRepository.findUserById(userId)
  if (!usuario) throw new NotFoundError("Usuario no encontrado")

  const sesion = await stripe.checkout.sessions.create({
    payment_method_types: ["card"],
    mode: "subscription",
    line_items: [
      {
        price: IDS_PRECIOS[plan as keyof typeof IDS_PRECIOS],
        quantity: 1,
      },
    ],
    customer_email: usuario.email,
    success_url: `${process.env.FRONTEND_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${process.env.FRONTEND_URL}/cancel`,
    metadata: {
      userId: usuario.id.toString(),
      plan,
    },
    subscription_data: {
      metadata: {
        userId: usuario.id.toString(),
        plan,
      },
    },
  })

  return sesion.url!
}

/**
 * Crea una sesión para el portal de autoservicio (Billing Portal) de Stripe.
 * Permite a los usuarios gestionar sus métodos de pago y cancelar suscripciones.
 */
export async function createPortalSessionService(
  userId: number
): Promise<string> {
  const sub = await paymentsRepository.findSubscriptionByUser(userId)
  if (!sub) throw new NotFoundError("No tienes una suscripción activa")

  const stripeSubId = sub.provider_subscription_id
  if (!stripeSubId) throw new ValidationError("Suscripción sin ID de Stripe")

  const stripeSub = await stripe.subscriptions.retrieve(stripeSubId)
  const customerId = (stripeSub as Stripe.Subscription).customer as string
  if (!customerId) throw new ValidationError("Stripe no devolvió customer")

  const portal = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${process.env.FRONTEND_URL}/cancel`,
  })
  return portal.url
}

/**
 * Reactiva una suscripción cancelada que aún está en su período de gracia.
 */
export async function reactivateSubscriptionService(
  userId: number
): Promise<void> {
  const sub = await paymentsRepository.findSubscriptionByUser(userId)
  if (!sub) throw new NotFoundError("No tienes una suscripción activa")

  if (sub.status !== "cancelled") {
    throw new ValidationError("La suscripción no está en período de gracia / cancelada")
  }

  const stripeSubId = sub.provider_subscription_id
  if (!stripeSubId) throw new ValidationError("Suscripción sin ID de Stripe")

  // Reactivar en Stripe quitando el flag de cancel_at_period_end
  await stripe.subscriptions.update(stripeSubId, {
    cancel_at_period_end: false,
  })

  // Sincronizar en DB local
  await paymentsRepository.updateSubscriptionStatus(stripeSubId, "active")
}


/**
 * Procesa eventos asíncronos enviados por los Webhooks de Stripe.
 * Implementa una capa de idempotencia mediante Redis para evitar el procesamiento
 * doble de eventos (event_id check durante 24h).
 *
 * @param rawBody Cuerpo crudo de la petición (necesario para validación de firma).
 * @param signature Firma digital de Stripe recibida en los encabezados.
 */
export async function processWebhookEventService(
  rawBody: Buffer,
  signature: string
): Promise<void> {
  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET as string
    )
  } catch {
    throw new ValidationError("Webhook inválido")
  }

  // Idempotencia básica: garantizar que procesamos cada evento una única vez (fail-open si Redis falla).
  if (isRedisReady()) {
    try {
      const seen = await redis.set(
        `stripe:event:${event.id}`,
        "1",
        "EX",
        60 * 60 * 24,
        "NX"
      )
      if (seen !== "OK") return
    } catch (error) {
      handleRedisError(`stripe:event:${event.id}`, error)
    }
  }

  switch (event.type) {
    /**
     * Pago inicial satisfactorio: activamos la suscripción y registramos la transacción.
     */
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session
      const userId = Number(session.metadata?.userId)
      const plan = session.metadata?.plan as "vip" | "pro"
      if (!Number.isInteger(userId) || userId <= 0 || !["vip", "pro"].includes(plan)) {
        throw new ValidationError("Metadata de suscripción inválida en webhook")
      }

      const stripeSubId = session.subscription as string
      if (stripeSubId) {
        const existingSub =
          await paymentsRepository.findSubscriptionByProviderId(stripeSubId)
        if (existingSub) break
      }

      const hoy = new Date()
      const finSuscripcion = new Date()
      finSuscripcion.setMonth(finSuscripcion.getMonth() + 1)

      await paymentsRepository.checkoutCompleted({
        userId,
        plan,
        startDate: hoy,
        endDate: finSuscripcion,
        stripeSubscriptionId: stripeSubId,
        amountTotal: (session.amount_total ?? 0) / 100,
        currency: session.currency ?? "eur",
        providerPaymentId: session.payment_intent as string,
      })
      break
    }

    /**
     * Ciclo de facturación recurrente completado con éxito.
     */
    case "invoice.payment_succeeded": {
      const invoice = event.data.object as Stripe.Invoice & {
        subscription?: string
        payment_intent?: string
      }
      const stripeSubId = invoice.subscription as string

      // Evitar procesar el pago inicial en este handler (ya manejado por checkout.session.completed)
      if (invoice.billing_reason === "subscription_create") break

      const nuevaFechaFin = new Date()
      nuevaFechaFin.setMonth(nuevaFechaFin.getMonth() + 1)
      const sub =
        await paymentsRepository.findSubscriptionByProviderId(stripeSubId)
      if (sub) {
        await paymentsRepository.renewSubscription(stripeSubId, nuevaFechaFin)
        await paymentsRepository.recordPayment({
          userId: sub.user_id,
          subscriptionId: sub.id,
          amount: (invoice.amount_paid ?? 0) / 100,
          currency: invoice.currency ?? "eur",
          providerPaymentId: (invoice.payment_intent as string) ?? invoice.id,
          status: "paid",
        })
      }
      break
    }

    /**
     * Fallo en el cobro de la mensualidad: expiramos temporalmente la suscripción.
     */
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice & {
        subscription?: string
        payment_intent?: string
      }
      const stripeSubId = invoice.subscription as string
      const sub =
        await paymentsRepository.findSubscriptionByProviderId(stripeSubId)
      if (sub) {
        await paymentsRepository.updateSubscriptionStatus(
          stripeSubId,
          "expired"
        )
        await paymentsRepository.recordPayment({
          userId: sub.user_id,
          subscriptionId: sub.id,
          amount: (invoice.amount_due ?? 0) / 100,
          currency: invoice.currency ?? "eur",
          providerPaymentId: (invoice.payment_intent as string) ?? invoice.id,
          status: "failed",
        })
      }
      break
    }

    /**
     * Cambios generales en el estado de la suscripción dictados por Stripe.
     */
    case "customer.subscription.updated": {
      const subscription = event.data.object as Stripe.Subscription & {
        current_period_end?: number
      }
      const endDate = subscription.current_period_end
        ? new Date(subscription.current_period_end * 1000)
        : undefined
      let status = mapStripeStatus(subscription.status)
      if (subscription.cancel_at_period_end && status === "active") {
        status = "cancelled"
      }
      await paymentsRepository.updateSubscriptionStatus(
        subscription.id,
        status,
        endDate
      )
      break
    }

    /**
     * Cancelación definitiva de la suscripción: degradamos al usuario al plan gratuito.
     */
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription
      await paymentsRepository.cancelSubscription(subscription.id)
      break
    }

    default:
      console.log(`Evento Stripe no manejado: ${event.type}`)
  }
}

/**
 * Sincroniza inmediatamente una sesión de pago de Stripe.
 * Utilizado por el frontend para activar la suscripción en tiempo real sin depender únicamente del webhook.
 */
export async function syncCheckoutSessionService(
  userId: number,
  sessionId: string
): Promise<{ status: string; membership: string }> {
  const session = await stripe.checkout.sessions.retrieve(sessionId)
  if (!session) throw new NotFoundError("Sesión no encontrada")

  if (Number(session.metadata?.userId) !== userId) {
    throw new ValidationError("La sesión no pertenece al usuario autenticado")
  }

  if (session.status !== "complete" && session.payment_status !== "paid") {
    return { status: "pending", membership: "free" }
  }

  const plan = session.metadata?.plan as "vip" | "pro"
  const stripeSubId = session.subscription as string

  // Verificar si la suscripción ya está en la base de datos
  const existingSub = await prisma.subscriptions.findFirst({
    where: { provider_subscription_id: stripeSubId },
  })

  if (!existingSub) {
    const hoy = new Date()
    const finSuscripcion = new Date()
    finSuscripcion.setMonth(finSuscripcion.getMonth() + 1)

    await paymentsRepository.checkoutCompleted({
      userId,
      plan,
      startDate: hoy,
      endDate: finSuscripcion,
      stripeSubscriptionId: stripeSubId,
      amountTotal: (session.amount_total ?? 0) / 100,
      currency: session.currency ?? "eur",
      providerPaymentId: (session.payment_intent as string) || "paid_session",
    })
  }

  return { status: "success", membership: plan }
}
