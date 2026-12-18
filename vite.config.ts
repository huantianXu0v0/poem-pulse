import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { ssecpAuthPlugin } from './server/ssecp-auth';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    base: './',
    plugins: [
      react(),
      ssecpAuthPlugin({
        appId: env.SSECP_APP_ID,
        appSecret: env.SSECP_APP_SECRET,
        authEndpoint: env.SSECP_AUTH_ENDPOINT,
        fixedClientIp: env.SSECP_USER_CLIENT_IP,
      }),
    ],
    server: {
      // 本机通过 ngrok 反向代理访问开发服务器时，放行 ngrok 分配的域名。
      allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io'],
    },
    preview: {
      allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io'],
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    },
  };
});
