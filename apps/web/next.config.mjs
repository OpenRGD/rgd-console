/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.RGD_VISUAL_LAB_BUILD === '1' ? {} : { output: 'standalone' }),
  poweredByHeader: false,
  reactStrictMode: true,
};
export default nextConfig;
