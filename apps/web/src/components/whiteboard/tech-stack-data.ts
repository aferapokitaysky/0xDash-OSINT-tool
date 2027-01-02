import type { ProviderResult } from '@/lib/api';

export type TechGroupKey =
  | 'language'
  | 'framework'
  | 'cms'
  | 'ui'
  | 'server'
  | 'cdn'
  | 'security'
  | 'analytics'
  | 'payment'
  | 'library';

export interface TechStackItem {
  name: string;
  group: TechGroupKey;
  version?: string;
  website?: string;
  confidence?: number;
}

export interface TechGroupSection {
  group: TechGroupKey;
  label: string;
  dotColor: string;
  items: TechStackItem[];
}

export const TECH_GROUP_ORDER: TechGroupKey[] = [
  'language',
  'framework',
  'cms',
  'ui',
  'server',
  'cdn',
  'security',
  'analytics',
  'payment',
  'library',
];

export const TECH_GROUP_META: Record<
  TechGroupKey,
  { label: string; shortLabel: string; dotColor: string; accentBg: string }
> = {
  language: {
    label: 'Языки и рантаймы',
    shortLabel: 'Языки',
    dotColor: '#60a5fa',
    accentBg: 'rgba(96, 165, 250, 0.14)',
  },
  framework: {
    label: 'Фреймворки',
    shortLabel: 'Фреймворки',
    dotColor: '#a78bfa',
    accentBg: 'rgba(167, 139, 250, 0.14)',
  },
  cms: {
    label: 'CMS и платформы',
    shortLabel: 'CMS',
    dotColor: '#34d399',
    accentBg: 'rgba(52, 211, 153, 0.14)',
  },
  ui: {
    label: 'UI и стили',
    shortLabel: 'UI / CSS',
    dotColor: '#38bdf8',
    accentBg: 'rgba(56, 189, 248, 0.14)',
  },
  server: {
    label: 'Веб-серверы',
    shortLabel: 'Серверы',
    dotColor: '#fbbf24',
    accentBg: 'rgba(251, 191, 36, 0.14)',
  },
  cdn: {
    label: 'CDN и хостинг',
    shortLabel: 'CDN / Cloud',
    dotColor: '#f59e0b',
    accentBg: 'rgba(245, 158, 11, 0.14)',
  },
  security: {
    label: 'Защита и WAF',
    shortLabel: 'Защита',
    dotColor: '#f43f5e',
    accentBg: 'rgba(244, 63, 94, 0.14)',
  },
  analytics: {
    label: 'Аналитика и трекеры',
    shortLabel: 'Аналитика',
    dotColor: '#2dd4bf',
    accentBg: 'rgba(45, 212, 191, 0.14)',
  },
  payment: {
    label: 'Платежи и виджеты',
    shortLabel: 'Платежи',
    dotColor: '#818cf8',
    accentBg: 'rgba(129, 140, 248, 0.14)',
  },
  library: {
    label: 'Библиотеки и движки',
    shortLabel: 'Библиотеки',
    dotColor: '#94a3b8',
    accentBg: 'rgba(148, 163, 184, 0.14)',
  },
};

interface KnownTechMeta {
  canonical?: string;
  group: TechGroupKey;
  website: string;
}

const KNOWN_TECH_LOOKUP: Record<string, KnownTechMeta> = {
  // Languages & runtimes
  php: { canonical: 'PHP', group: 'language', website: 'https://www.php.net' },
  javascript: { canonical: 'JavaScript', group: 'language', website: 'https://developer.mozilla.org' },
  typescript: { canonical: 'TypeScript', group: 'language', website: 'https://www.typescriptlang.org' },
  'node.js': { canonical: 'Node.js', group: 'language', website: 'https://nodejs.org' },
  nodejs: { canonical: 'Node.js', group: 'language', website: 'https://nodejs.org' },
  python: { canonical: 'Python', group: 'language', website: 'https://www.python.org' },
  go: { canonical: 'Go', group: 'language', website: 'https://go.dev' },
  golang: { canonical: 'Go', group: 'language', website: 'https://go.dev' },
  ruby: { canonical: 'Ruby', group: 'language', website: 'https://www.ruby-lang.org' },
  java: { canonical: 'Java', group: 'language', website: 'https://www.java.com' },
  'asp.net': { canonical: 'ASP.NET', group: 'language', website: 'https://dotnet.microsoft.com' },
  dotnet: { canonical: 'ASP.NET', group: 'language', website: 'https://dotnet.microsoft.com' },
  rust: { canonical: 'Rust', group: 'language', website: 'https://www.rust-lang.org' },
  elixir: { canonical: 'Elixir', group: 'language', website: 'https://elixir-lang.org' },
  webassembly: { canonical: 'WebAssembly', group: 'language', website: 'https://webassembly.org' },

  // Frameworks
  'next.js': { canonical: 'Next.js', group: 'framework', website: 'https://nextjs.org' },
  nextjs: { canonical: 'Next.js', group: 'framework', website: 'https://nextjs.org' },
  'nuxt.js': { canonical: 'Nuxt.js', group: 'framework', website: 'https://nuxt.com' },
  nuxt: { canonical: 'Nuxt.js', group: 'framework', website: 'https://nuxt.com' },
  react: { canonical: 'React', group: 'framework', website: 'https://react.dev' },
  'vue.js': { canonical: 'Vue.js', group: 'framework', website: 'https://vuejs.org' },
  vue: { canonical: 'Vue.js', group: 'framework', website: 'https://vuejs.org' },
  angular: { canonical: 'Angular', group: 'framework', website: 'https://angular.dev' },
  svelte: { canonical: 'Svelte', group: 'framework', website: 'https://svelte.dev' },
  sveltekit: { canonical: 'SvelteKit', group: 'framework', website: 'https://kit.svelte.dev' },
  astro: { canonical: 'Astro', group: 'framework', website: 'https://astro.build' },
  remix: { canonical: 'Remix', group: 'framework', website: 'https://remix.run' },
  gatsby: { canonical: 'Gatsby', group: 'framework', website: 'https://www.gatsbyjs.com' },
  vite: { canonical: 'Vite', group: 'framework', website: 'https://vite.dev' },
  webpack: { canonical: 'Webpack', group: 'framework', website: 'https://webpack.js.org' },
  express: { canonical: 'Express', group: 'framework', website: 'https://expressjs.com' },
  nestjs: { canonical: 'NestJS', group: 'framework', website: 'https://nestjs.com' },
  laravel: { canonical: 'Laravel', group: 'framework', website: 'https://laravel.com' },
  symfony: { canonical: 'Symfony', group: 'framework', website: 'https://symfony.com' },
  django: { canonical: 'Django', group: 'framework', website: 'https://www.djangoproject.com' },
  flask: { canonical: 'Flask', group: 'framework', website: 'https://flask.palletsprojects.com' },
  fastapi: { canonical: 'FastAPI', group: 'framework', website: 'https://fastapi.tiangolo.com' },
  'ruby on rails': { canonical: 'Ruby on Rails', group: 'framework', website: 'https://rubyonrails.org' },
  rails: { canonical: 'Ruby on Rails', group: 'framework', website: 'https://rubyonrails.org' },
  'spring boot': { canonical: 'Spring Boot', group: 'framework', website: 'https://spring.io' },
  phoenix: { canonical: 'Phoenix', group: 'framework', website: 'https://www.phoenixframework.org' },
  alpinejs: { canonical: 'Alpine.js', group: 'framework', website: 'https://alpinejs.dev' },
  'alpine.js': { canonical: 'Alpine.js', group: 'framework', website: 'https://alpinejs.dev' },
  htmx: { canonical: 'HTMX', group: 'framework', website: 'https://htmx.org' },
  solidjs: { canonical: 'SolidJS', group: 'framework', website: 'https://www.solidjs.com' },
  preact: { canonical: 'Preact', group: 'framework', website: 'https://preactjs.com' },
  'electron': { canonical: 'Electron', group: 'framework', website: 'https://www.electronjs.org' },

  // CMS & platforms
  wordpress: { canonical: 'WordPress', group: 'cms', website: 'https://wordpress.org' },
  woocommerce: { canonical: 'WooCommerce', group: 'cms', website: 'https://woocommerce.com' },
  shopify: { canonical: 'Shopify', group: 'cms', website: 'https://www.shopify.com' },
  drupal: { canonical: 'Drupal', group: 'cms', website: 'https://www.drupal.org' },
  joomla: { canonical: 'Joomla', group: 'cms', website: 'https://www.joomla.org' },
  wix: { canonical: 'Wix', group: 'cms', website: 'https://www.wix.com' },
  webflow: { canonical: 'Webflow', group: 'cms', website: 'https://webflow.com' },
  squarespace: { canonical: 'Squarespace', group: 'cms', website: 'https://www.squarespace.com' },
  tilda: { canonical: 'Tilda', group: 'cms', website: 'https://tilda.cc' },
  '1c-bitrix': { canonical: '1C-Bitrix', group: 'cms', website: 'https://www.1c-bitrix.ru' },
  bitrix: { canonical: '1C-Bitrix', group: 'cms', website: 'https://www.1c-bitrix.ru' },
  ghost: { canonical: 'Ghost', group: 'cms', website: 'https://ghost.org' },
  magento: { canonical: 'Magento', group: 'cms', website: 'https://business.adobe.com' },
  prestashop: { canonical: 'PrestaShop', group: 'cms', website: 'https://prestashop.com' },
  opencart: { canonical: 'OpenCart', group: 'cms', website: 'https://www.opencart.com' },
  strapi: { canonical: 'Strapi', group: 'cms', website: 'https://strapi.io' },
  contentful: { canonical: 'Contentful', group: 'cms', website: 'https://www.contentful.com' },
  sanity: { canonical: 'Sanity', group: 'cms', website: 'https://www.sanity.io' },
  framer: { canonical: 'Framer', group: 'cms', website: 'https://www.framer.com' },
  mediawiki: { canonical: 'MediaWiki', group: 'cms', website: 'https://www.mediawiki.org' },
  discourse: { canonical: 'Discourse', group: 'cms', website: 'https://www.discourse.org' },
  xenforo: { canonical: 'XenForo', group: 'cms', website: 'https://xenforo.com' },

  // UI & CSS
  'tailwind css': { canonical: 'Tailwind CSS', group: 'ui', website: 'https://tailwindcss.com' },
  tailwind: { canonical: 'Tailwind CSS', group: 'ui', website: 'https://tailwindcss.com' },
  bootstrap: { canonical: 'Bootstrap', group: 'ui', website: 'https://getbootstrap.com' },
  'material ui': { canonical: 'Material UI', group: 'ui', website: 'https://mui.com' },
  mui: { canonical: 'Material UI', group: 'ui', website: 'https://mui.com' },
  'ant design': { canonical: 'Ant Design', group: 'ui', website: 'https://ant.design' },
  'chakra ui': { canonical: 'Chakra UI', group: 'ui', website: 'https://chakra-ui.com' },
  'radix ui': { canonical: 'Radix UI', group: 'ui', website: 'https://www.radix-ui.com' },
  'shadcn/ui': { canonical: 'shadcn/ui', group: 'ui', website: 'https://ui.shadcn.com' },
  'font awesome': { canonical: 'Font Awesome', group: 'ui', website: 'https://fontawesome.com' },
  'google fonts': { canonical: 'Google Fonts', group: 'ui', website: 'https://fonts.google.com' },
  bulma: { canonical: 'Bulma', group: 'ui', website: 'https://bulma.io' },
  vuetify: { canonical: 'Vuetify', group: 'ui', website: 'https://vuetifyjs.com' },
  'element ui': { canonical: 'Element UI', group: 'ui', website: 'https://element-plus.org' },
  lucide: { canonical: 'Lucide', group: 'ui', website: 'https://lucide.dev' },

  // Web servers & proxies
  nginx: { canonical: 'Nginx', group: 'server', website: 'https://nginx.org' },
  apache: { canonical: 'Apache', group: 'server', website: 'https://httpd.apache.org' },
  'apache http server': { canonical: 'Apache', group: 'server', website: 'https://httpd.apache.org' },
  caddy: { canonical: 'Caddy', group: 'server', website: 'https://caddyserver.com' },
  traefik: { canonical: 'Traefik', group: 'server', website: 'https://traefik.io' },
  litespeed: { canonical: 'LiteSpeed', group: 'server', website: 'https://www.litespeedtech.com' },
  openresty: { canonical: 'OpenResty', group: 'server', website: 'https://openresty.org' },
  iis: { canonical: 'Microsoft IIS', group: 'server', website: 'https://www.iis.net' },
  'microsoft iis': { canonical: 'Microsoft IIS', group: 'server', website: 'https://www.iis.net' },
  'microsoft-iis': { canonical: 'Microsoft IIS', group: 'server', website: 'https://www.iis.net' },
  envoy: { canonical: 'Envoy', group: 'server', website: 'https://www.envoyproxy.io' },
  haproxy: { canonical: 'HAProxy', group: 'server', website: 'https://www.haproxy.org' },
  gunicorn: { canonical: 'Gunicorn', group: 'server', website: 'https://gunicorn.org' },
  uvicorn: { canonical: 'Uvicorn', group: 'server', website: 'https://www.uvicorn.org' },
  varnish: { canonical: 'Varnish', group: 'server', website: 'https://varnish-cache.org' },
  tomcat: { canonical: 'Apache Tomcat', group: 'server', website: 'https://tomcat.apache.org' },
  'apache tomcat': { canonical: 'Apache Tomcat', group: 'server', website: 'https://tomcat.apache.org' },
  cowboy: { canonical: 'Cowboy', group: 'server', website: 'https://ninenines.eu' },

  // CDN & PaaS
  cloudflare: { canonical: 'Cloudflare', group: 'cdn', website: 'https://www.cloudflare.com' },
  'cloudflare cdn': { canonical: 'Cloudflare', group: 'cdn', website: 'https://www.cloudflare.com' },
  'cloudflare pages': { canonical: 'Cloudflare Pages', group: 'cdn', website: 'https://pages.cloudflare.com' },
  vercel: { canonical: 'Vercel', group: 'cdn', website: 'https://vercel.com' },
  netlify: { canonical: 'Netlify', group: 'cdn', website: 'https://www.netlify.com' },
  fastly: { canonical: 'Fastly', group: 'cdn', website: 'https://www.fastly.com' },
  akamai: { canonical: 'Akamai', group: 'cdn', website: 'https://www.akamai.com' },
  'aws cloudfront': { canonical: 'AWS CloudFront', group: 'cdn', website: 'https://aws.amazon.com' },
  cloudfront: { canonical: 'AWS CloudFront', group: 'cdn', website: 'https://aws.amazon.com' },
  'amazon s3': { canonical: 'Amazon S3', group: 'cdn', website: 'https://aws.amazon.com' },
  'aws': { canonical: 'AWS', group: 'cdn', website: 'https://aws.amazon.com' },
  'google cloud': { canonical: 'Google Cloud', group: 'cdn', website: 'https://cloud.google.com' },
  'azure': { canonical: 'Microsoft Azure', group: 'cdn', website: 'https://azure.microsoft.com' },
  heroku: { canonical: 'Heroku', group: 'cdn', website: 'https://www.heroku.com' },
  'github pages': { canonical: 'GitHub Pages', group: 'cdn', website: 'https://pages.github.com' },
  'fly.io': { canonical: 'Fly.io', group: 'cdn', website: 'https://fly.io' },
  render: { canonical: 'Render', group: 'cdn', website: 'https://render.com' },
  railway: { canonical: 'Railway', group: 'cdn', website: 'https://railway.app' },
  bunnycdn: { canonical: 'BunnyCDN', group: 'cdn', website: 'https://bunny.net' },
  'digitalocean': { canonical: 'DigitalOcean', group: 'cdn', website: 'https://www.digitalocean.com' },
  firebase: { canonical: 'Firebase', group: 'cdn', website: 'https://firebase.google.com' },
  supabase: { canonical: 'Supabase', group: 'cdn', website: 'https://supabase.com' },

  // Security & WAF
  recaptcha: { canonical: 'reCAPTCHA', group: 'security', website: 'https://www.google.com/recaptcha' },
  'google recaptcha': { canonical: 'reCAPTCHA', group: 'security', website: 'https://www.google.com/recaptcha' },
  hcaptcha: { canonical: 'hCaptcha', group: 'security', website: 'https://www.hcaptcha.com' },
  'cloudflare turnstile': { canonical: 'Cloudflare Turnstile', group: 'security', website: 'https://www.cloudflare.com' },
  'ddos-guard': { canonical: 'DDoS-Guard', group: 'security', website: 'https://ddos-guard.net' },
  imperva: { canonical: 'Imperva', group: 'security', website: 'https://www.imperva.com' },
  sucuri: { canonical: 'Sucuri', group: 'security', website: 'https://sucuri.net' },
  datadome: { canonical: 'DataDome', group: 'security', website: 'https://datadome.co' },
  'aws waf': { canonical: 'AWS WAF', group: 'security', website: 'https://aws.amazon.com' },
  hsts: { canonical: 'HSTS', group: 'security', website: 'https://developer.mozilla.org' },

  // Analytics & monitoring
  'google analytics': { canonical: 'Google Analytics', group: 'analytics', website: 'https://analytics.google.com' },
  'google tag manager': { canonical: 'Google Tag Manager', group: 'analytics', website: 'https://tagmanager.google.com' },
  'yandex metrika': { canonical: 'Yandex Metrika', group: 'analytics', website: 'https://metrica.yandex.com' },
  'meta pixel': { canonical: 'Meta Pixel', group: 'analytics', website: 'https://www.facebook.com' },
  'facebook pixel': { canonical: 'Meta Pixel', group: 'analytics', website: 'https://www.facebook.com' },
  hotjar: { canonical: 'Hotjar', group: 'analytics', website: 'https://www.hotjar.com' },
  'microsoft clarity': { canonical: 'Microsoft Clarity', group: 'analytics', website: 'https://clarity.microsoft.com' },
  mixpanel: { canonical: 'Mixpanel', group: 'analytics', website: 'https://mixpanel.com' },
  amplitude: { canonical: 'Amplitude', group: 'analytics', website: 'https://amplitude.com' },
  posthog: { canonical: 'PostHog', group: 'analytics', website: 'https://posthog.com' },
  plausible: { canonical: 'Plausible', group: 'analytics', website: 'https://plausible.io' },
  matomo: { canonical: 'Matomo', group: 'analytics', website: 'https://matomo.org' },
  sentry: { canonical: 'Sentry', group: 'analytics', website: 'https://sentry.io' },
  datadog: { canonical: 'Datadog', group: 'analytics', website: 'https://www.datadoghq.com' },
  segment: { canonical: 'Segment', group: 'analytics', website: 'https://segment.com' },
  'tiktok pixel': { canonical: 'TikTok Pixel', group: 'analytics', website: 'https://www.tiktok.com' },
  'cloudflare insights': { canonical: 'Cloudflare Insights', group: 'analytics', website: 'https://www.cloudflare.com' },

  // Payments & widgets
  stripe: { canonical: 'Stripe', group: 'payment', website: 'https://stripe.com' },
  paypal: { canonical: 'PayPal', group: 'payment', website: 'https://www.paypal.com' },
  adyen: { canonical: 'Adyen', group: 'payment', website: 'https://www.adyen.com' },
  'apple pay': { canonical: 'Apple Pay', group: 'payment', website: 'https://www.apple.com' },
  intercom: { canonical: 'Intercom', group: 'payment', website: 'https://www.intercom.com' },
  zendesk: { canonical: 'Zendesk', group: 'payment', website: 'https://www.zendesk.com' },
  crisp: { canonical: 'Crisp', group: 'payment', website: 'https://crisp.chat' },
  tawk: { canonical: 'Tawk.to', group: 'payment', website: 'https://www.tawk.to' },
  'tawk.to': { canonical: 'Tawk.to', group: 'payment', website: 'https://www.tawk.to' },
  livechat: { canonical: 'LiveChat', group: 'payment', website: 'https://www.livechat.com' },
  jivosite: { canonical: 'JivoChat', group: 'payment', website: 'https://www.jivochat.com' },
  jivochat: { canonical: 'JivoChat', group: 'payment', website: 'https://www.jivochat.com' },
  'telegram widget': { canonical: 'Telegram Widget', group: 'payment', website: 'https://telegram.org' },

  // Libraries & engines
  jquery: { canonical: 'jQuery', group: 'library', website: 'https://jquery.com' },
  lodash: { canonical: 'Lodash', group: 'library', website: 'https://lodash.com' },
  axios: { canonical: 'Axios', group: 'library', website: 'https://axios-http.com' },
  'socket.io': { canonical: 'Socket.IO', group: 'library', website: 'https://socket.io' },
  'three.js': { canonical: 'Three.js', group: 'library', website: 'https://threejs.org' },
  threejs: { canonical: 'Three.js', group: 'library', website: 'https://threejs.org' },
  pixijs: { canonical: 'PixiJS', group: 'library', website: 'https://pixijs.com' },
  'pixi.js': { canonical: 'PixiJS', group: 'library', website: 'https://pixijs.com' },
  phaser: { canonical: 'Phaser', group: 'library', website: 'https://phaser.io' },
  gsap: { canonical: 'GSAP', group: 'library', website: 'https://gsap.com' },
  'chart.js': { canonical: 'Chart.js', group: 'library', website: 'https://www.chartjs.org' },
  'd3.js': { canonical: 'D3.js', group: 'library', website: 'https://d3js.org' },
  swiper: { canonical: 'Swiper', group: 'library', website: 'https://swiperjs.com' },
  lottie: { canonical: 'Lottie', group: 'library', website: 'https://lottiefiles.com' },
  redux: { canonical: 'Redux', group: 'library', website: 'https://redux.js.org' },
  zustand: { canonical: 'Zustand', group: 'library', website: 'https://zustand-demo.pmnd.rs' },
  'react router': { canonical: 'React Router', group: 'library', website: 'https://reactrouter.com' },
  'tanstack query': { canonical: 'TanStack Query', group: 'library', website: 'https://tanstack.com' },
  graphql: { canonical: 'GraphQL', group: 'library', website: 'https://graphql.org' },
  'apollo client': { canonical: 'Apollo Client', group: 'library', website: 'https://www.apollographql.com' },
  'framer motion': { canonical: 'Framer Motion', group: 'library', website: 'https://www.framer.com' },
  'ethers.js': { canonical: 'ethers.js', group: 'library', website: 'https://ethers.org' },
  'web3.js': { canonical: 'Web3.js', group: 'library', website: 'https://web3js.org' },
  walletconnect: { canonical: 'WalletConnect', group: 'library', website: 'https://walletconnect.com' },
  'open graph': { canonical: 'Open Graph', group: 'library', website: 'https://ogp.me' },
  pwa: { canonical: 'PWA', group: 'library', website: 'https://web.dev' },
  'core-js': { canonical: 'core-js', group: 'library', website: 'https://github.com' },
  'moment.js': { canonical: 'Moment.js', group: 'library', website: 'https://momentjs.com' },
  'day.js': { canonical: 'Day.js', group: 'library', website: 'https://day.js.org' },
  i18next: { canonical: 'i18next', group: 'library', website: 'https://www.i18next.com' },
  'maplibre gl': { canonical: 'MapLibre GL', group: 'library', website: 'https://maplibre.org' },
  leaflet: { canonical: 'Leaflet', group: 'library', website: 'https://leafletjs.com' },
  docker: { canonical: 'Docker', group: 'server', website: 'https://www.docker.com' },
  kubernetes: { canonical: 'Kubernetes', group: 'server', website: 'https://kubernetes.io' },
};

const VALID_GROUPS = new Set<string>(TECH_GROUP_ORDER);

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function isTechGroup(v: unknown): v is TechGroupKey {
  return typeof v === 'string' && VALID_GROUPS.has(v);
}

/**
 * Extracts a clean hostname from a technology's official website URL for favicon resolution.
 */
export function techHostname(website?: string): string {
  if (!website) return '';
  try {
    const normalized = /^https?:\/\//i.test(website) ? website : `https://${website}`;
    return new URL(normalized).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Splits strings like "nginx/1.27.5", "PHP/8.3.1", or "Apache/2.4.58 (Ubuntu)" into { name, version }.
 */
export function parseTechToken(raw: string): { name: string; version?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Strip parenthesized OS suffixes like "(Ubuntu)" or "(Debian)"
  const withoutOs = trimmed.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const slashMatch = withoutOs.match(/^([A-Za-z0-9.+#_-]+(?:\s+[A-Za-z0-9.+#_-]+)?)\/([\d]+(?:\.[\d]+){0,3})/);
  if (slashMatch) {
    return { name: slashMatch[1].trim(), version: slashMatch[2].trim() };
  }
  const spaceVerMatch = withoutOs.match(/^([A-Za-z][A-Za-z0-9.+#_-]+(?:\s+[A-Za-z][A-Za-z0-9.+#_-]+)?)\s+v?([\d]+\.[\d]+(?:\.[\d]+)?)$/);
  if (spaceVerMatch) {
    return { name: spaceVerMatch[1].trim(), version: spaceVerMatch[2].trim() };
  }
  return { name: withoutOs.slice(0, 48) };
}

export function resolveKnownTech(
  rawName: string,
  override?: { group?: unknown; version?: unknown; website?: unknown; confidence?: unknown },
): TechStackItem | null {
  const parsed = parseTechToken(rawName);
  if (!parsed || !parsed.name) return null;

  const key = parsed.name.toLowerCase();
  const known = KNOWN_TECH_LOOKUP[key];
  const canonicalName = known?.canonical ?? parsed.name;
  const group: TechGroupKey = isTechGroup(override?.group)
    ? override.group
    : known?.group ?? 'library';
  let overrideWebsite: string | undefined;
  if (typeof override?.website === 'string') {
    const trimmedSite = override.website.trim();
    if (trimmedSite && !/[\u0000-\u001F\u007F]/.test(trimmedSite)) {
      try {
        const parsedUrl = new URL(trimmedSite);
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
          overrideWebsite = trimmedSite;
        }
      } catch {
        // ignore invalid override URL
      }
    }
  }
  const website = overrideWebsite ?? known?.website;
  const version =
    typeof override?.version === 'string' && override.version.trim()
      ? override.version.trim()
      : parsed.version;
  const confidence =
    typeof override?.confidence === 'number' && Number.isFinite(override.confidence)
      ? override.confidence
      : undefined;

  return {
    name: canonicalName,
    group,
    ...(version ? { version } : {}),
    ...(website ? { website } : {}),
    ...(confidence !== undefined ? { confidence } : {}),
  };
}

/**
 * Extracts deduplicated, logo-enriched technologies from an entity's provider results.
 * Reads rich `tech_details` from Wappalyzer-compatible `web-tech-trackers`, and gracefully
 * enriches legacy flat `technologies`, `server`, `x_powered_by`, and SSL/header hints.
 */
export function extractTechStackFromResults(results: ProviderResult[] = []): TechStackItem[] {
  const byKey = new Map<string, TechStackItem>();

  const upsert = (item: TechStackItem | null) => {
    if (!item || !item.name) return;
    const key = item.name.toLowerCase();
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      return;
    }
    byKey.set(key, {
      name: prev.name,
      group: prev.group !== 'library' ? prev.group : item.group,
      version: prev.version || item.version,
      website: prev.website || item.website,
      confidence: Math.max(prev.confidence ?? 0, item.confidence ?? 0) || undefined,
    });
  };

  for (const res of results) {
    if (res.status !== 'OK' || !res.data) continue;
    const d = asObj(res.data);

    // 1. Rich structured Wappalyzer detections (`tech_details`)
    if (Array.isArray(d.tech_details)) {
      for (const raw of d.tech_details) {
        const obj = asObj(raw);
        const name = typeof obj.name === 'string' ? obj.name : '';
        if (!name) continue;
        upsert(
          resolveKnownTech(name, {
            group: obj.group,
            version: obj.version,
            website: obj.website,
            confidence: obj.confidence,
          }),
        );
      }
    }

    // 2. Flat `technologies` / `detected_technologies` arrays (legacy or external providers)
    const flatTechs = Array.isArray(d.technologies)
      ? d.technologies
      : Array.isArray(d.detected_technologies)
        ? d.detected_technologies
        : [];
    for (const entry of flatTechs) {
      if (typeof entry === 'string') {
        upsert(resolveKnownTech(entry));
      } else if (entry && typeof entry === 'object') {
        const obj = asObj(entry);
        if (typeof obj.name === 'string') {
          upsert(
            resolveKnownTech(obj.name, {
              group: obj.group,
              version: obj.version,
              website: obj.website,
              confidence: obj.confidence,
            }),
          );
        }
      }
    }

    // 3. HTTP Server / X-Powered-By headers (works even if only `http-headers` ran!)
    const hdrs = asObj(d.headers);
    const serverHdr = typeof d.server === 'string' ? d.server : typeof hdrs.server === 'string' ? hdrs.server : '';
    if (serverHdr) {
      const parsed = parseTechToken(serverHdr);
      if (parsed && KNOWN_TECH_LOOKUP[parsed.name.toLowerCase()]) {
        upsert(resolveKnownTech(serverHdr));
      }
    }
    const poweredBy =
      typeof d.x_powered_by === 'string'
        ? d.x_powered_by
        : typeof d.powered_by === 'string'
          ? d.powered_by
          : typeof hdrs['x-powered-by'] === 'string'
            ? hdrs['x-powered-by']
            : '';
    if (poweredBy) {
      const parsed = parseTechToken(poweredBy);
      if (parsed && KNOWN_TECH_LOOKUP[parsed.name.toLowerCase()]) {
        upsert(resolveKnownTech(poweredBy));
      }
    }

    // 4. SSL CN hints like "TRAEFIK DEFAULT CERT"
    const subjectObj = asObj(d.subject);
    const cn = String(d.subject_cn ?? d.common_name ?? subjectObj.CN ?? '');
    if (/traefik/i.test(cn)) {
      upsert(resolveKnownTech('Traefik'));
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const ga = TECH_GROUP_ORDER.indexOf(a.group);
    const gb = TECH_GROUP_ORDER.indexOf(b.group);
    if (ga !== gb) return ga - gb;
    const ca = a.confidence ?? 80;
    const cb = b.confidence ?? 80;
    if (ca !== cb) return cb - ca;
    return a.name.localeCompare(b.name);
  });
}

export function groupTechStack(items: TechStackItem[]): TechGroupSection[] {
  const buckets = new Map<TechGroupKey, TechStackItem[]>();
  for (const item of items) {
    const grp: TechGroupKey = isTechGroup(item.group) ? item.group : 'library';
    const arr = buckets.get(grp) ?? [];
    arr.push(item);
    buckets.set(grp, arr);
  }
  const sections: TechGroupSection[] = [];
  for (const group of TECH_GROUP_ORDER) {
    const list = buckets.get(group);
    if (!list || list.length === 0) continue;
    const meta = TECH_GROUP_META[group];
    sections.push({
      group,
      label: meta.shortLabel,
      dotColor: meta.dotColor,
      items: list,
    });
  }
  return sections;
}
