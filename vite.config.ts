import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  build: {assetsInlineLimit: 0}, // the app's policy allows no data: fonts
  plugins: [react(), tailwindcss()],
});
