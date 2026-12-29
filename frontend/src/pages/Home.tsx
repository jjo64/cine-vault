// import TextType from './TextType';
import Landing from "../components/Landing";
import { HomeLoggedPage as HomeLogged } from "@/features/home";
import { useAuthStore } from "../store/useAuthStore";
import { SeoHead } from "../components/SeoHead";
import { buildWebSiteSchema } from "../utils/seo/buildMovieSchema";

const Home: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const authReady = useAuthStore((s) => s.authReady);

  if (!authReady) {
    return (
      <div
        aria-busy="true"
        aria-label="Cargando CineVault"
        style={{
          minHeight: "100vh",
          background: "#080808",
          padding: "96px clamp(16px, 4vw, 52px) 48px",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            display: "grid",
            gap: 20,
          }}
        >
          <div
            style={{
              height: 44,
              width: "min(360px, 70%)",
              background: "linear-gradient(90deg, #111111 25%, #1a1a1a 50%, #111111 75%)",
              border: "1px solid #1f1f1f",
            }}
          />
          <div
            style={{
              height: 240,
              width: "100%",
              background: "linear-gradient(90deg, #111111 25%, #181818 50%, #111111 75%)",
              border: "1px solid #1f1f1f",
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <SeoHead.Page
        title="CineVault — El diario cinematográfico que te define"
        description="Guardá películas en tu vault, escribí reseñas, llevá tu diario de cine y recibí una recomendación irrechazable cada noche. Para los que hacen del cine su vida."
        canonical="https://cinevault.art/"
        structuredData={buildWebSiteSchema("https://cinevault.art")}
      />
      {user ? <HomeLogged username={user.username} /> : <Landing />}
    </>
  );
};
export default Home;
