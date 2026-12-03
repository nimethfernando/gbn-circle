/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      {
        source: '/join',
        destination: '/contact',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
