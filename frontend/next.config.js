/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  // Emit a self-contained server bundle so the Docker runtime stage doesn't
  // need to copy node_modules. Required by the Dockerfile.
  output: 'standalone',
};

module.exports = nextConfig;
