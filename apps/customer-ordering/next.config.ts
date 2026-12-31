import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@pos/ui', '@pos/types', '@pos/validation', '@pos/business-logic'],
};

export default nextConfig;
