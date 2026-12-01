import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { koMessages } from './src/locales/ko/messages';

function injectHtmlMetaPlugin(): Plugin {
  return {
    name: 'inject-html-meta',
    transformIndexHtml(html) {
      const { title, description } = koMessages.meta;
      const siteUrl = 'https://autosca.cloud/';
      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebSite',
            name: title,
            url: siteUrl,
            description,
            inLanguage: 'ko-KR',
          },
          {
            '@type': 'WebApplication',
            name: title,
            url: siteUrl,
            description,
            applicationCategory: 'SecurityApplication',
            operatingSystem: 'Any',
            inLanguage: 'ko-KR',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'KRW',
            },
          },
        ],
      };

      return {
        html: html.replace(/<title>.*?<\/title>/i, `<title>${title}</title>`),
        tags: [
          { tag: 'meta', attrs: { name: 'description', content: description }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'canonical', href: siteUrl }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:type', content: 'website' }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:site_name', content: title }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:title', content: title }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:description', content: description }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:url', content: siteUrl }, injectTo: 'head' },
          {
            tag: 'script',
            attrs: { type: 'application/ld+json' },
            children: JSON.stringify(jsonLd),
            injectTo: 'head',
          },
        ],
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), injectHtmlMetaPlugin()],
  server: {
    port: 5173,
    open: false,
    proxy: {
      '/api-auth': {
        target: 'https://api.autosca.cloud',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-auth/, ''),
        cookieDomainRewrite: '',
      },
    },
  },
});
