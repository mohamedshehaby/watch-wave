/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    TMBD_IMAGE_BASE_URL: process.env.TMBD_IMAGE_BASE_URL,
  },

  images: {
    unoptimized: true,
    // remotePatterns: [
    //   {
    //     protocol: "https",
    //     hostname: "image.tmdb.org",
    //     port: "",
    //     pathname: "/t/p/**",
    //   },
    // ],
  },

  logging: {
    fetches: {
      fullUrl: true,
    },
  },
};

module.exports = nextConfig;
