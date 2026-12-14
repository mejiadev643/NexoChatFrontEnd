/** @type {import('next').NextConfig} */
const nextConfig = {
  // Necesario para la imagen de producción del Dockerfile.
  output: 'standalone',
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  reactStrictMode: false
}

export default nextConfig
