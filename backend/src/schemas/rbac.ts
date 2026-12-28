/**
 * @file rbac.ts
 * @description Esquemas de validación Zod para rutas administrativas (RBAC).
 */

import { z } from "zod"

export const newsCategorySchema = z.enum([
  "estrenos",
  "premios",
  "actores",
  "directores",
  "streaming",
])

export const createNewsSchema = z.object({
  title: z
    .string({ error: "El título es requerido" })
    .trim()
    .min(2, "El título debe tener al menos 2 caracteres")
    .max(255, "El título no puede superar los 255 caracteres"),
  content: z
    .string({ error: "El contenido es requerido" })
    .trim()
    .min(2, "El contenido debe tener al menos 2 caracteres")
    .max(20000, "El contenido es demasiado largo"),
  category: newsCategorySchema.optional(),
})

export const updateNewsSchema = z
  .object({
    title: z.string().trim().min(2).max(255).optional(),
    content: z.string().trim().min(2).max(20000).optional(),
    category: newsCategorySchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debe proporcionar al menos un campo para actualizar",
  })

export const resolveReportAdminSchema = z.object({
  status: z.enum(["pending", "resolved", "rejected"]),
})

export const changeUserRoleSchema = z.object({
  role: z.enum(["admin", "editor", "user"]),
})

export const userActivityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
})
