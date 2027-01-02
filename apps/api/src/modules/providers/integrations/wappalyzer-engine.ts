export type TechGroup =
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

export interface DetectedTechnology {
  name: string;
  group: TechGroup;
  version?: string;
  website: string;
  confidence: number;
}

export interface WappalyzerInput {
  url: string;
  headers: Record<string, string>;
  cookies?: string[];
  html: string;
  scriptBundleSnippet?: string;
}

interface TechRule {
  name: string;
  group: TechGroup;
  website: string;
  headers?: Record<string, RegExp>;
  cookies?: RegExp[];
  meta?: Record<string, RegExp>;
  scripts?: RegExp[];
  html?: RegExp[];
  bundle?: RegExp[];
  implies?: string[];
}

export const TECH_GROUP_ORDER: TechGroup[] = [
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

const TECH_RULES: TechRule[] = [
  // ================= LANGUAGES =================
  {
    name: 'PHP',
    group: 'language',
    website: 'https://www.php.net',
    headers: { 'x-powered-by': /php(?:\/([\d.]+))?/i, server: /php(?:\/([\d.]+))?/i },
    cookies: [/^PHPSESSID$/i],
    html: [/\.php(?:[?"']|$)/i],
  },
  {
    name: 'JavaScript',
    group: 'language',
    website: 'https://developer.mozilla.org',
    html: [/<script\b/i],
  },
  {
    name: 'TypeScript',
    group: 'language',
    website: 'https://www.typescriptlang.org',
    scripts: [/\.tsx?(?:[?#]|$)/i],
    bundle: [/__decorate\b|__awaiter\b|__importDefault\b/],
  },
  {
    name: 'Python',
    group: 'language',
    website: 'https://www.python.org',
    headers: { server: /python(?:\/([\d.]+))?|werkzeug|gunicorn|uvicorn|aiohttp|tornado/i, 'x-powered-by': /python/i },
  },
  {
    name: 'Go',
    group: 'language',
    website: 'https://go.dev',
    headers: { server: /\b(?:caddy|traefik|fasthttp|fiber|echo|gin)\b/i },
  },
  {
    name: 'Ruby',
    group: 'language',
    website: 'https://www.ruby-lang.org',
    headers: { 'x-powered-by': /phusion passenger|ruby/i, server: /puma|unicorn|webrick|thin/i },
  },
  {
    name: 'Java',
    group: 'language',
    website: 'https://www.java.com',
    headers: { 'x-powered-by': /servlet|jsp|jsf|jboss|wildfly|glassfish/i, server: /tomcat|jetty|undertow|glassfish/i },
    cookies: [/^JSESSIONID$/i],
  },
  {
    name: 'C# / .NET',
    group: 'language',
    website: 'https://dotnet.microsoft.com',
    headers: { 'x-powered-by': /asp\.net/i, 'x-aspnet-version': /([\d.]+)/i, server: /kestrel|microsoft-iis/i },
    cookies: [/^ASP\.NET_SessionId$/i, /^\.AspNetCore\./i],
  },
  {
    name: 'Rust',
    group: 'language',
    website: 'https://www.rust-lang.org',
    headers: { server: /\b(?:actix|rocket|hyper|axum)\b/i },
  },
  {
    name: 'WebAssembly',
    group: 'language',
    website: 'https://webassembly.org',
    scripts: [/\.wasm(?:[?#]|$)/i],
    html: [/WebAssembly\.instantiate|\.wasm["']/i],
    bundle: [/WebAssembly\.(?:instantiate|compile|Module)/],
  },

  // ================= FRAMEWORKS =================
  {
    name: 'Next.js',
    group: 'framework',
    website: 'https://nextjs.org',
    headers: { 'x-powered-by': /next\.js(?:[\s/]([\d.]+))?/i, 'x-nextjs-cache': /.+/, 'x-nextjs-matched-path': /.+/ },
    html: [/\/_next\/static\//i, /id=["']__NEXT_DATA__["']/i, /self\.__next_f\s*=/i],
    implies: ['React', 'Node.js', 'JavaScript'],
  },
  {
    name: 'Nuxt.js',
    group: 'framework',
    website: 'https://nuxt.com',
    headers: { 'x-powered-by': /nuxt/i },
    html: [/__NUXT__|\/_nuxt\//i, /id=["']__nuxt["']/i],
    implies: ['Vue.js', 'Node.js', 'JavaScript'],
  },
  {
    name: 'React',
    group: 'framework',
    website: 'https://react.dev',
    scripts: [/react(?:\.production|\.development)?(?:\.min)?\.js/i, /react-dom/i],
    html: [/data-reactroot|data-reactid|__REACT_DEVTOOLS_GLOBAL_HOOK__/i],
    bundle: [/__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|createElement\(["']div["']|react\.element|react-dom/],
    implies: ['JavaScript'],
  },
  {
    name: 'Vue.js',
    group: 'framework',
    website: 'https://vuejs.org',
    scripts: [/vue(?:\.runtime)?(?:\.global)?(?:\.prod)?(?:\.min)?\.js/i],
    html: [/data-v-[a-f0-9]{6,10}\b/i, /__VUE__|__vue_app__/i],
    bundle: [/__VUE_OPTIONS_API__|createVNode|defineComponent|__v_isRef/],
    implies: ['JavaScript'],
  },
  {
    name: 'Angular',
    group: 'framework',
    website: 'https://angular.dev',
    scripts: [/angular(?:\.min)?\.js|main\.[a-f0-9]+\.js/i],
    html: [/ng-version=["']([\d.]+)["']/i, /<app-root\b|ng-app=/i],
    bundle: [/ngDevMode|ɵɵdefineComponent|@angular\/core/],
    implies: ['TypeScript', 'JavaScript'],
  },
  {
    name: 'Svelte',
    group: 'framework',
    website: 'https://svelte.dev',
    html: [/class=["'][^"']{0,256}svelte-[a-z0-9]{5,}/i, /__sveltekit_/i],
    bundle: [/svelte-announcer|create_ssr_component|SvelteComponent/],
    implies: ['JavaScript'],
  },
  {
    name: 'SvelteKit',
    group: 'framework',
    website: 'https://kit.svelte.dev',
    html: [/__sveltekit_|\/_app\/immutable\//i],
    implies: ['Svelte', 'Vite', 'Node.js', 'JavaScript'],
  },
  {
    name: 'Astro',
    group: 'framework',
    website: 'https://astro.build',
    meta: { generator: /astro(?:\s+v?([\d.]+))?/i },
    html: [/<astro-island\b|data-astro-cid-/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Remix',
    group: 'framework',
    website: 'https://remix.run',
    html: [/window\.__remixContext|__remixManifest/i],
    implies: ['React', 'Node.js', 'JavaScript'],
  },
  {
    name: 'Gatsby',
    group: 'framework',
    website: 'https://www.gatsbyjs.com',
    meta: { generator: /gatsby(?:\s+([\d.]+))?/i },
    html: [/id=["']___gatsby["']/i],
    implies: ['React', 'JavaScript'],
  },
  {
    name: 'Vite',
    group: 'framework',
    website: 'https://vite.dev',
    scripts: [/\/assets\/index-[A-Za-z0-9_-]{6,}\.js/i, /\/@vite\/client/i],
    html: [/<script[^>]{1,256}type=["']module["'][^>]{1,256}src=["'][^"']{0,256}\/assets\/[^"']{1,128}\.js["']/i, /data-vite-theme/i],
    bundle: [/__vite__mapDeps|import\.meta\.env/],
    implies: ['JavaScript'],
  },
  {
    name: 'SolidJS',
    group: 'framework',
    website: 'https://www.solidjs.com',
    html: [/data-hk=["']\d+-\d+["']|_\$HY\b/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Laravel',
    group: 'framework',
    website: 'https://laravel.com',
    cookies: [/^laravel_session$/i, /^laravel_token$/i],
    html: [/name=["']csrf-token["'][^>]{1,128}content=["'][A-Za-z0-9]{40}["']/i],
    implies: ['PHP'],
  },
  {
    name: 'Livewire',
    group: 'framework',
    website: 'https://livewire.laravel.com',
    html: [/wire:id=|wire:initial-data|livewire\.js/i],
    implies: ['Laravel', 'PHP'],
  },
  {
    name: 'Inertia.js',
    group: 'framework',
    website: 'https://inertiajs.com',
    html: [/data-page=["']\{&quot;component&quot;/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Symfony',
    group: 'framework',
    website: 'https://symfony.com',
    headers: { 'x-debug-token': /.+/ },
    cookies: [/^sf_redirect$/i],
    implies: ['PHP'],
  },
  {
    name: 'Django',
    group: 'framework',
    website: 'https://www.djangoproject.com',
    cookies: [/^csrftoken$/i, /^django_language$/i],
    html: [/name=["']csrfmiddlewaretoken["']/i],
    implies: ['Python'],
  },
  {
    name: 'Flask',
    group: 'framework',
    website: 'https://flask.palletsprojects.com',
    headers: { server: /werkzeug(?:\/([\d.]+))?/i },
    implies: ['Python'],
  },
  {
    name: 'FastAPI',
    group: 'framework',
    website: 'https://fastapi.tiangolo.com',
    headers: { server: /uvicorn/i },
    html: [/\/openapi\.json|SwaggerUIBundle/i],
    implies: ['Python'],
  },
  {
    name: 'Express',
    group: 'framework',
    website: 'https://expressjs.com',
    headers: { 'x-powered-by': /^express$/i },
    cookies: [/^connect\.sid$/i],
    implies: ['Node.js', 'JavaScript'],
  },
  {
    name: 'NestJS',
    group: 'framework',
    website: 'https://nestjs.com',
    headers: { 'x-powered-by': /nestjs/i },
    implies: ['Node.js', 'TypeScript', 'JavaScript'],
  },
  {
    name: 'Ruby on Rails',
    group: 'framework',
    website: 'https://rubyonrails.org',
    headers: { 'x-powered-by': /rails/i, 'x-runtime': /^0\.\d+$/ },
    cookies: [/_rails_session/i],
    html: [/meta[^>]{1,128}name=["']csrf-param["'][^>]{1,128}content=["']authenticity_token["']/i],
    implies: ['Ruby'],
  },
  {
    name: 'Spring',
    group: 'framework',
    website: 'https://spring.io',
    headers: { 'x-application-context': /.+/ },
    html: [/Whitelabel Error Page/i],
    implies: ['Java'],
  },
  {
    name: 'ASP.NET',
    group: 'framework',
    website: 'https://dotnet.microsoft.com/apps/aspnet',
    headers: { 'x-powered-by': /asp\.net/i, 'x-aspnet-version': /([\d.]+)/i },
    cookies: [/^ASP\.NET_SessionId$/i, /^\.AspNetCore\./i],
    html: [/__VIEWSTATE|__EVENTVALIDATION/],
    implies: ['C# / .NET'],
  },

  // ================= CMS & PLATFORMS =================
  {
    name: 'WordPress',
    group: 'cms',
    website: 'https://wordpress.org',
    meta: { generator: /wordpress(?:\s+([\d.]+))?/i },
    html: [/\/wp-content\/|\/wp-includes\//i, /wp-json/i],
    cookies: [/^wordpress_/i, /^wp-settings-/i],
    implies: ['PHP'],
  },
  {
    name: 'WooCommerce',
    group: 'cms',
    website: 'https://woocommerce.com',
    meta: { generator: /woocommerce(?:\s+([\d.]+))?/i },
    html: [/woocommerce-no-js|wc-blocks|\/plugins\/woocommerce\//i],
    cookies: [/^woocommerce_/i],
    implies: ['WordPress', 'PHP'],
  },
  {
    name: 'Shopify',
    group: 'cms',
    website: 'https://www.shopify.com',
    headers: { 'x-shopify-stage': /.+/, 'x-shopid': /.+/ },
    html: [/cdn\.shopify\.com|Shopify\.theme/i],
    cookies: [/^_shopify_/i],
  },
  {
    name: '1C-Bitrix',
    group: 'cms',
    website: 'https://www.1c-bitrix.ru',
    headers: { 'x-powered-cms': /bitrix/i },
    cookies: [/^BITRIX_SM_/i],
    html: [/\/bitrix\/(?:js|templates|cache)\//i],
    implies: ['PHP'],
  },
  {
    name: 'Tilda',
    group: 'cms',
    website: 'https://tilda.cc',
    html: [/tildacdn\.com|tilda-blocks|t-records/i],
  },
  {
    name: 'Webflow',
    group: 'cms',
    website: 'https://webflow.com',
    meta: { generator: /webflow/i },
    html: [/data-wf-site=|assets\.website-files\.com|w-mod-js/i],
  },
  {
    name: 'Wix',
    group: 'cms',
    website: 'https://www.wix.com',
    headers: { 'x-wix-request-id': /.+/ },
    meta: { generator: /wix\.com/i },
    html: [/static\.wixstatic\.com|wix-thunderbolt/i],
  },
  {
    name: 'Squarespace',
    group: 'cms',
    website: 'https://www.squarespace.com',
    html: [/static1\.squarespace\.com|squarespace\.com/i],
    cookies: [/^crumb$/i],
  },
  {
    name: 'Framer',
    group: 'cms',
    website: 'https://www.framer.com',
    meta: { generator: /framer/i },
    html: [/framerusercontent\.com|data-framer-name/i],
    implies: ['React', 'JavaScript'],
  },
  {
    name: 'Drupal',
    group: 'cms',
    website: 'https://www.drupal.org',
    headers: { 'x-generator': /drupal(?:\s+([\d.]+))?/i, 'x-drupal-cache': /.+/ },
    meta: { generator: /drupal(?:\s+([\d.]+))?/i },
    html: [/\/sites\/default\/files\/|drupalSettings/i],
    implies: ['PHP'],
  },
  {
    name: 'Joomla',
    group: 'cms',
    website: 'https://www.joomla.org',
    meta: { generator: /joomla!?(?:\s+([\d.]+))?/i },
    html: [/\/media\/jui\/|Joomla\.JText/i],
    implies: ['PHP'],
  },
  {
    name: 'Ghost',
    group: 'cms',
    website: 'https://ghost.org',
    meta: { generator: /ghost(?:\s+([\d.]+))?/i },
    html: [/ghost-portal|\/content\/images\//i],
    implies: ['Node.js', 'JavaScript'],
  },
  {
    name: 'Magento',
    group: 'cms',
    website: 'https://business.adobe.com/products/magento/magento-commerce.html',
    html: [/Mage\.Cookies|text\/x-magento-init|\/static\/version\d+\/frontend\//i],
    cookies: [/^mage-cache-sessid$/i],
    implies: ['PHP'],
  },
  {
    name: 'OpenCart',
    group: 'cms',
    website: 'https://www.opencart.com',
    html: [/catalog\/view\/theme\/|route=common\/home/i],
    implies: ['PHP'],
  },
  {
    name: 'PrestaShop',
    group: 'cms',
    website: 'https://www.prestashop.com',
    meta: { generator: /prestashop/i },
    html: [/prestashop|\/themes\/[^/]+\/assets\/js\/theme\.js/i],
    implies: ['PHP'],
  },
  {
    name: 'Hugo',
    group: 'cms',
    website: 'https://gohugo.io',
    meta: { generator: /hugo(?:\s+([\d.]+))?/i },
  },
  {
    name: 'Docusaurus',
    group: 'cms',
    website: 'https://docusaurus.io',
    meta: { generator: /docusaurus(?:\s+v?([\d.]+))?/i },
    implies: ['React', 'JavaScript'],
  },
  {
    name: 'MediaWiki',
    group: 'cms',
    website: 'https://www.mediawiki.org',
    meta: { generator: /mediawiki(?:\s+([\d.]+))?/i },
    implies: ['PHP'],
  },

  // ================= UI & CSS =================
  {
    name: 'Tailwind CSS',
    group: 'ui',
    website: 'https://tailwindcss.com',
    scripts: [/cdn\.tailwindcss\.com/i],
    html: [/tailwindcss|--tw-ring-color|--tw-translate-x/i, /class=["'][^"']{0,256}(?:flex\s+items-center|grid-cols-\d|bg-slate-\d|bg-zinc-\d|text-sm\s+font-)/i],
    bundle: [/--tw-border-spacing-x|--tw-ring-offset-width/],
  },
  {
    name: 'Bootstrap',
    group: 'ui',
    website: 'https://getbootstrap.com',
    scripts: [/bootstrap(?:\.bundle)?(?:\.min)?\.js(?:[?@]([\d.]+))?/i],
    html: [/bootstrap(?:\.min)?\.css/i, /--bs-body-bg|data-bs-toggle/i],
  },
  {
    name: 'Material UI',
    group: 'ui',
    website: 'https://mui.com',
    html: [/MuiBox-root|MuiButton-root|MuiTypography-root/i],
    bundle: [/MuiButtonBase|@mui\/material/],
    implies: ['React'],
  },
  {
    name: 'Ant Design',
    group: 'ui',
    website: 'https://ant.design',
    html: [/ant-layout|ant-btn|ant-modal/i],
    implies: ['React'],
  },
  {
    name: 'Chakra UI',
    group: 'ui',
    website: 'https://chakra-ui.com',
    html: [/chakra-ui|css-chakra/i],
    implies: ['React'],
  },
  {
    name: 'Font Awesome',
    group: 'ui',
    website: 'https://fontawesome.com',
    scripts: [/kit\.fontawesome\.com/i],
    html: [/font-awesome|fontawesome|fa-solid\s+fa-/i],
  },
  {
    name: 'Google Fonts',
    group: 'ui',
    website: 'https://fonts.google.com',
    html: [/fonts\.googleapis\.com|fonts\.gstatic\.com/i],
  },

  // ================= SERVERS & PROXIES =================
  {
    name: 'Nginx',
    group: 'server',
    website: 'https://nginx.org',
    headers: { server: /\bnginx(?:\/([\d.]+))?/i },
  },
  {
    name: 'OpenResty',
    group: 'server',
    website: 'https://openresty.org',
    headers: { server: /openresty(?:\/([\d.]+))?/i },
    implies: ['Nginx'],
  },
  {
    name: 'Apache',
    group: 'server',
    website: 'https://httpd.apache.org',
    headers: { server: /\bapache(?:\/([\d.]+))?/i },
  },
  {
    name: 'LiteSpeed',
    group: 'server',
    website: 'https://www.litespeedtech.com',
    headers: { server: /litespeed/i, 'x-litespeed-cache': /.+/ },
  },
  {
    name: 'Caddy',
    group: 'server',
    website: 'https://caddyserver.com',
    headers: { server: /\bcaddy\b/i },
    implies: ['Go'],
  },
  {
    name: 'Traefik',
    group: 'server',
    website: 'https://traefik.io',
    headers: { server: /traefik/i },
    implies: ['Go'],
  },
  {
    name: 'IIS',
    group: 'server',
    website: 'https://www.iis.net',
    headers: { server: /microsoft-iis(?:\/([\d.]+))?/i },
  },
  {
    name: 'Envoy',
    group: 'server',
    website: 'https://www.envoyproxy.io',
    headers: { server: /\benvoy\b/i, 'x-envoy-upstream-service-time': /.+/ },
  },
  {
    name: 'Varnish',
    group: 'server',
    website: 'https://varnish-cache.org',
    headers: { via: /varnish/i, 'x-varnish': /.+/ },
  },
  {
    name: 'Node.js',
    group: 'server',
    website: 'https://nodejs.org',
    headers: { 'x-powered-by': /node\.?js/i },
    implies: ['JavaScript'],
  },
  {
    name: 'Apache Tomcat',
    group: 'server',
    website: 'https://tomcat.apache.org',
    headers: { server: /apache-coyote|tomcat(?:\/([\d.]+))?/i },
    implies: ['Java'],
  },

  // ================= CDN & HOSTING =================
  {
    name: 'Cloudflare',
    group: 'cdn',
    website: 'https://www.cloudflare.com',
    headers: { server: /cloudflare/i, 'cf-ray': /.+/, 'cf-cache-status': /.+/ },
    cookies: [/^__cf_bm$/i, /^cf_clearance$/i],
  },
  {
    name: 'AWS CloudFront',
    group: 'cdn',
    website: 'https://aws.amazon.com/cloudfront/',
    headers: { 'x-amz-cf-id': /.+/, via: /cloudfront/i, server: /cloudfront/i },
  },
  {
    name: 'Vercel',
    group: 'cdn',
    website: 'https://vercel.com',
    headers: { server: /^vercel$/i, 'x-vercel-id': /.+/, 'x-vercel-cache': /.+/ },
  },
  {
    name: 'Netlify',
    group: 'cdn',
    website: 'https://www.netlify.com',
    headers: { server: /^netlify$/i, 'x-nf-request-id': /.+/ },
  },
  {
    name: 'Fastly',
    group: 'cdn',
    website: 'https://www.fastly.com',
    headers: { 'x-served-by': /cache-/i, via: /varnish/i, 'fastly-restarts': /.+/ },
  },
  {
    name: 'Akamai',
    group: 'cdn',
    website: 'https://www.akamai.com',
    headers: { server: /akamaighost/i, 'x-akamai-transformed': /.+/ },
  },
  {
    name: 'BunnyCDN',
    group: 'cdn',
    website: 'https://bunny.net',
    headers: { server: /bunnycdn/i, 'cdn-pullzone': /.+/ },
  },
  {
    name: 'GitHub Pages',
    group: 'cdn',
    website: 'https://pages.github.com',
    headers: { server: /^github\.com$/i, 'x-github-request-id': /.+/ },
  },
  {
    name: 'Firebase',
    group: 'cdn',
    website: 'https://firebase.google.com',
    scripts: [/gstatic\.com\/firebasejs/i, /\/__\/firebase\//i],
    html: [/firebaseapp\.com|firebaseConfig/i],
  },
  {
    name: 'Supabase',
    group: 'cdn',
    website: 'https://supabase.com',
    html: [/\.supabase\.co\b/i],
    bundle: [/supabase\.co\/rest\/v1|createClient[^;\n]{0,120}supabase/],
  },
  {
    name: 'jsDelivr',
    group: 'cdn',
    website: 'https://www.jsdelivr.com',
    html: [/cdn\.jsdelivr\.net/i],
  },
  {
    name: 'cdnjs',
    group: 'cdn',
    website: 'https://cdnjs.com',
    html: [/cdnjs\.cloudflare\.com/i],
  },

  // ================= SECURITY / WAF / CAPTCHA =================
  {
    name: 'DDoS-Guard',
    group: 'security',
    website: 'https://ddos-guard.net',
    headers: { server: /ddos-guard/i },
    cookies: [/^__ddg1_/i, /^__ddg2_/i],
  },
  {
    name: 'Sucuri',
    group: 'security',
    website: 'https://sucuri.net',
    headers: { server: /sucuri/i, 'x-sucuri-id': /.+/ },
  },
  {
    name: 'Imperva',
    group: 'security',
    website: 'https://www.imperva.com',
    headers: { 'x-iinfo': /.+/, 'x-cdn': /imperva|incapsula/i },
    cookies: [/^visid_incap_/i, /^incap_ses_/i],
  },
  {
    name: 'Qrator',
    group: 'security',
    website: 'https://qrator.net',
    headers: { server: /qrator/i },
  },
  {
    name: 'Cloudflare Turnstile',
    group: 'security',
    website: 'https://www.cloudflare.com/products/turnstile/',
    scripts: [/challenges\.cloudflare\.com\/turnstile/i],
    html: [/cf-turnstile/i],
  },
  {
    name: 'reCAPTCHA',
    group: 'security',
    website: 'https://www.google.com/recaptcha',
    scripts: [/google\.com\/recaptcha|gstatic\.com\/recaptcha/i],
    html: [/g-recaptcha/i],
  },
  {
    name: 'hCaptcha',
    group: 'security',
    website: 'https://www.hcaptcha.com',
    scripts: [/js\.hcaptcha\.com/i],
    html: [/h-captcha/i],
  },

  // ================= ANALYTICS & TRACKERS =================
  {
    name: 'Google Analytics',
    group: 'analytics',
    website: 'https://analytics.google.com',
    scripts: [/google-analytics\.com\/(?:analytics|ga)\.js|googletagmanager\.com\/gtag\/js/i],
    html: [/\bgtag\(\s*['"]config['"]|\bUA-\d{4,10}-\d{1,4}\b|\bG-[A-Z0-9]{6,12}\b/],
    cookies: [/^_ga$/i, /^_gid$/i],
  },
  {
    name: 'Google Tag Manager',
    group: 'analytics',
    website: 'https://tagmanager.google.com',
    scripts: [/googletagmanager\.com\/gtm\.js/i],
    html: [/\bGTM-[A-Z0-9]{5,10}\b/],
  },
  {
    name: 'Yandex Metrika',
    group: 'analytics',
    website: 'https://metrica.yandex.com',
    scripts: [/mc\.yandex\.ru\/metrika/i],
    html: [/mc\.yandex\.ru\/metrika|\bym\(\s*\d{5,10}\s*,/i],
    cookies: [/^_ym_uid$/i],
  },
  {
    name: 'Meta Pixel',
    group: 'analytics',
    website: 'https://www.facebook.com/business/tools/meta-pixel',
    scripts: [/connect\.facebook\.net\/[^"']*fbevents\.js/i],
    html: [/fbq\(\s*['"]init['"]/i],
    cookies: [/^_fbp$/i],
  },
  {
    name: 'TikTok Pixel',
    group: 'analytics',
    website: 'https://ads.tiktok.com',
    scripts: [/analytics\.tiktok\.com/i],
    html: [/ttq\.load\(/i],
  },
  {
    name: 'VK Pixel',
    group: 'analytics',
    website: 'https://vk.com',
    scripts: [/vk\.com\/js\/api\/openapi\.js|top-fwz1\.mail\.ru/i],
    html: [/VK\.Retargeting/i],
  },
  {
    name: 'Hotjar',
    group: 'analytics',
    website: 'https://www.hotjar.com',
    scripts: [/static\.hotjar\.com/i],
    html: [/hjid\s*[:=]/i],
  },
  {
    name: 'Microsoft Clarity',
    group: 'analytics',
    website: 'https://clarity.microsoft.com',
    scripts: [/clarity\.ms\/tag\//i],
  },
  {
    name: 'Sentry',
    group: 'analytics',
    website: 'https://sentry.io',
    scripts: [/browser\.sentry-cdn\.com|sentry\.io/i],
    html: [/Sentry\.init\(|ingest\.sentry\.io/i],
    bundle: [/ingest(?:\.[a-z0-9-]+)?\.sentry\.io|@sentry\/browser/],
  },
  {
    name: 'PostHog',
    group: 'analytics',
    website: 'https://posthog.com',
    scripts: [/posthog\.com/i],
    bundle: [/posthog-js|us\.i\.posthog\.com|eu\.i\.posthog\.com/],
  },
  {
    name: 'Amplitude',
    group: 'analytics',
    website: 'https://amplitude.com',
    scripts: [/cdn\.amplitude\.com/i],
  },
  {
    name: 'Mixpanel',
    group: 'analytics',
    website: 'https://mixpanel.com',
    scripts: [/cdn\.mxpnl\.com/i],
  },
  {
    name: 'Matomo',
    group: 'analytics',
    website: 'https://matomo.org',
    scripts: [/matomo\.js|piwik\.js/i],
  },
  {
    name: 'Plausible',
    group: 'analytics',
    website: 'https://plausible.io',
    scripts: [/plausible\.io\/js\//i],
  },

  // ================= PAYMENTS & WIDGETS =================
  {
    name: 'Stripe',
    group: 'payment',
    website: 'https://stripe.com',
    scripts: [/js\.stripe\.com/i],
    cookies: [/^__stripe_mid$/i],
  },
  {
    name: 'PayPal',
    group: 'payment',
    website: 'https://www.paypal.com',
    scripts: [/paypal\.com\/sdk\/js|paypalobjects\.com/i],
  },
  {
    name: 'Intercom',
    group: 'payment',
    website: 'https://www.intercom.com',
    scripts: [/widget\.intercom\.io/i],
    cookies: [/^intercom-session/i],
  },
  {
    name: 'Crisp',
    group: 'payment',
    website: 'https://crisp.chat',
    scripts: [/client\.crisp\.chat/i],
  },
  {
    name: 'Zendesk',
    group: 'payment',
    website: 'https://www.zendesk.com',
    scripts: [/static\.zdassets\.com/i],
  },
  {
    name: 'JivoSite',
    group: 'payment',
    website: 'https://www.jivochat.com',
    scripts: [/code\.jivosite\.com|code\.jivo\.ru/i],
  },
  {
    name: 'Tawk.to',
    group: 'payment',
    website: 'https://www.tawk.to',
    scripts: [/embed\.tawk\.to/i],
  },
  {
    name: 'Telegram WebApp',
    group: 'payment',
    website: 'https://telegram.org',
    scripts: [/telegram\.org\/js\/telegram-web-app\.js|telegram-widget\.js/i],
    html: [/Telegram\.WebApp/i],
  },

  // ================= JS LIBRARIES & ENGINES =================
  {
    name: 'jQuery',
    group: 'library',
    website: 'https://jquery.com',
    scripts: [/jquery(?:[-.](\d+\.\d+(?:\.\d+)?))?(?:\.min)?\.js/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Webpack',
    group: 'library',
    website: 'https://webpack.js.org',
    html: [/webpackChunk|webpackJsonp/i],
    bundle: [/webpackChunk|__webpack_require__/],
    implies: ['JavaScript'],
  },
  {
    name: 'Socket.IO',
    group: 'library',
    website: 'https://socket.io',
    scripts: [/socket\.io(?:\.min)?\.js/i],
    html: [/\/socket\.io\//i],
    bundle: [/socket\.io-client|EIO=4&transport=/],
    implies: ['JavaScript'],
  },
  {
    name: 'Three.js',
    group: 'library',
    website: 'https://threejs.org',
    scripts: [/three(?:\.module)?(?:\.min)?\.js/i],
    bundle: [/THREE\.WebGLRenderer|__THREE__/],
    implies: ['JavaScript'],
  },
  {
    name: 'PixiJS',
    group: 'library',
    website: 'https://pixijs.com',
    scripts: [/pixi(?:\.min)?\.js/i],
    bundle: [/PIXI\.Application|pixi\.js/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Phaser',
    group: 'library',
    website: 'https://phaser.io',
    scripts: [/phaser(?:\.min)?\.js/i],
    bundle: [/Phaser\.Game|PHASER_VERSION/],
    implies: ['JavaScript'],
  },
  {
    name: 'GSAP',
    group: 'library',
    website: 'https://gsap.com',
    scripts: [/gsap(?:\.min)?\.js|TweenMax/i],
    bundle: [/gsap\.registerPlugin|ScrollTrigger/],
    implies: ['JavaScript'],
  },
  {
    name: 'Chart.js',
    group: 'library',
    website: 'https://www.chartjs.org',
    scripts: [/chart(?:\.umd)?(?:\.min)?\.js/i],
    implies: ['JavaScript'],
  },
  {
    name: 'MapLibre',
    group: 'library',
    website: 'https://maplibre.org',
    scripts: [/maplibre-gl/i],
    html: [/maplibregl/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Leaflet',
    group: 'library',
    website: 'https://leafletjs.com',
    scripts: [/leaflet(?:\.min)?\.js/i],
    html: [/leaflet\.css/i],
    implies: ['JavaScript'],
  },
  {
    name: 'Alpine.js',
    group: 'library',
    website: 'https://alpinejs.dev',
    scripts: [/alpinejs/i],
    html: [/\bx-data=["']/i],
    implies: ['JavaScript'],
  },
  {
    name: 'HTMX',
    group: 'library',
    website: 'https://htmx.org',
    scripts: [/htmx(?:\.min)?\.js/i],
    html: [/\bhx-(?:get|post|swap|target)=["']/i],
    implies: ['JavaScript'],
  },
  {
    name: 'GraphQL',
    group: 'library',
    website: 'https://graphql.org',
    html: [/\/graphql["']|__APOLLO_STATE__/i],
    bundle: [/ApolloClient|\/graphql\b/],
  },
];

const RULES_BY_NAME = new Map<string, TechRule>(TECH_RULES.map((r) => [r.name, r]));

export function extractScriptUrls(html: string): string[] {
  const urls: string[] = [];
  const re = /<script\b[^>]{1,512}\bsrc=["']([^"']{1,512})["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && urls.length < 60) {
    const src = m[1].trim();
    if (src) urls.push(src);
  }
  return urls;
}

export function extractMetaTags(html: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const metaRe = /<meta\b[^>]{1,512}>/gi;
  let m: RegExpExecArray | null;
  let count = 0;
  while ((m = metaRe.exec(html)) !== null && count < 200) {
    count++;
    const tag = m[0];
    const nameMatch = tag.match(/\b(?:name|property)=["']([^"']{1,128})["']/i);
    const contentMatch = tag.match(/\bcontent=["']([^"']{0,512})["']/i);
    if (!nameMatch || !contentMatch) continue;
    const key = nameMatch[1].trim().toLowerCase();
    const val = contentMatch[1].trim();
    if (!key || !val) continue;
    if (!out[key]) out[key] = [];
    out[key].push(val);
  }
  return out;
}

export function parseCookieNames(setCookieHeaders: string[]): string[] {
  const names = new Set<string>();
  for (const raw of setCookieHeaders) {
    const first = raw.split(';')[0] ?? '';
    const eq = first.indexOf('=');
    const name = (eq > 0 ? first.slice(0, eq) : first).trim();
    if (name) names.add(name);
  }
  return Array.from(names);
}

/**
 * Picks the best same-origin entry JS bundle URL to probe on minimal CSR SPA shells
 * (e.g. Vite `/assets/index-xxx.js` or Webpack `/static/js/main.xxx.js`).
 */
export function pickSameOriginEntryScript(baseUrl: string, scriptUrls: string[]): string | null {
  let origin: string;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return null;
  }
  const candidates: string[] = [];
  for (const src of scriptUrls) {
    if (src.startsWith('data:') || src.startsWith('blob:')) continue;
    try {
      const resolved = new URL(src, baseUrl);
      if (resolved.origin !== origin) continue;
      if (!/\.m?js(?:[?#]|$)/i.test(resolved.pathname)) continue;
      candidates.push(resolved.toString());
    } catch {
      continue;
    }
  }
  if (candidates.length === 0) return null;
  const preferred = candidates.find((u) => /\/(?:assets\/index|static\/js\/main|app|main|bundle)/i.test(u));
  return preferred ?? candidates[0];
}

function cleanVersion(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/^v/i, '');
  if (!/^\d+(?:\.\d+){0,3}$/.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Runs Wappalyzer-compatible fingerprinting across HTTP headers, cookies, meta tags,
 * script URLs, HTML markup, optional CSR JS bundle snippet, and `implies` chains.
 */
export function detectTechnologies(input: WappalyzerInput): DetectedTechnology[] {
  const normHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers ?? {})) {
    if (typeof v === 'string' && v.trim()) {
      normHeaders[k.toLowerCase()] = v.trim();
    }
  }

  const html = (input.html || '').slice(0, 200_000);
  const bundle = (input.scriptBundleSnippet || '').slice(0, 140_000);
  const scripts = extractScriptUrls(html);
  const metas = extractMetaTags(html);
  const cookies = input.cookies ?? [];

  const detected = new Map<string, DetectedTechnology>();

  const recordHit = (rule: TechRule, confidence: number, version?: string) => {
    const existing = detected.get(rule.name);
    const cleanedVer = cleanVersion(version);
    if (existing) {
      existing.confidence = Math.min(100, Math.max(existing.confidence, confidence));
      if (!existing.version && cleanedVer) existing.version = cleanedVer;
    } else {
      detected.set(rule.name, {
        name: rule.name,
        group: rule.group,
        ...(cleanedVer ? { version: cleanedVer } : {}),
        website: rule.website,
        confidence,
      });
    }
  };

  for (const rule of TECH_RULES) {
    let matched = false;
    let confidence = 0;
    let version: string | undefined;

    if (rule.headers) {
      for (const [hName, re] of Object.entries(rule.headers)) {
        const hVal = normHeaders[hName.toLowerCase()];
        if (!hVal) continue;
        const m = hVal.match(re);
        if (m) {
          matched = true;
          confidence = Math.max(confidence, 100);
          if (!version && m[1]) version = m[1];
        }
      }
    }

    if (rule.cookies && cookies.length > 0) {
      for (const cRe of rule.cookies) {
        if (cookies.some((c) => cRe.test(c))) {
          matched = true;
          confidence = Math.max(confidence, 95);
        }
      }
    }

    if (rule.meta) {
      for (const [mName, re] of Object.entries(rule.meta)) {
        const vals = metas[mName.toLowerCase()] ?? [];
        for (const val of vals) {
          const m = val.match(re);
          if (m) {
            matched = true;
            confidence = Math.max(confidence, 100);
            if (!version && m[1]) version = m[1];
          }
        }
      }
    }

    if (rule.scripts && scripts.length > 0) {
      for (const sRe of rule.scripts) {
        for (const src of scripts) {
          const m = src.match(sRe);
          if (m) {
            matched = true;
            confidence = Math.max(confidence, 95);
            if (!version && m[1]) version = m[1];
          }
        }
      }
    }

    if (rule.html && html) {
      for (const hRe of rule.html) {
        const m = html.match(hRe);
        if (m) {
          matched = true;
          confidence = Math.max(confidence, 90);
          if (!version && m[1]) version = m[1];
        }
      }
    }

    if (rule.bundle && bundle) {
      for (const bRe of rule.bundle) {
        const m = bundle.match(bRe);
        if (m) {
          matched = true;
          confidence = Math.max(confidence, 85);
          if (!version && m[1]) version = m[1];
        }
      }
    }

    if (matched) {
      recordHit(rule, confidence, version);
    }
  }

  // Resolve transitive `implies` dependency chains (e.g. Next.js -> React -> JavaScript + Node.js)
  const queue = Array.from(detected.keys());
  const visitedImplies = new Set<string>(queue);
  while (queue.length > 0) {
    const name = queue.shift()!;
    const rule = RULES_BY_NAME.get(name);
    if (!rule?.implies) continue;
    for (const impliedName of rule.implies) {
      const target = RULES_BY_NAME.get(impliedName);
      if (!target) continue;
      recordHit(target, 80);
      if (!visitedImplies.has(impliedName)) {
        visitedImplies.add(impliedName);
        queue.push(impliedName);
      }
    }
  }

  const groupRank = new Map<TechGroup, number>(TECH_GROUP_ORDER.map((g, i) => [g, i]));
  return Array.from(detected.values()).sort((a, b) => {
    const gDiff = (groupRank.get(a.group) ?? 99) - (groupRank.get(b.group) ?? 99);
    if (gDiff !== 0) return gDiff;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.name.localeCompare(b.name);
  });
}

export function groupDetectedTechnologies(items: DetectedTechnology[]): Record<string, string[]> {
  const grouped: Record<string, string[]> = {};
  for (const item of items) {
    const label = item.version ? `${item.name} ${item.version}` : item.name;
    if (!grouped[item.group]) grouped[item.group] = [];
    if (!grouped[item.group].includes(label)) grouped[item.group].push(label);
  }
  return grouped;
}
