**[Русский](P2_INTELLIGENCE_WORKBENCH.ru.md) · [🇺🇦 Українська](P2_INTELLIGENCE_WORKBENCH.uk.md) · [🇬🇧 English](P2_INTELLIGENCE_WORKBENCH.md)**

# P2 — джерела, кореляція графа й хронологія інциденту

## Відповідальність

| Область | Відповідальний |
|---|---|
| Інтеграції провайдерів, нормалізація даних, черги, ліміти, умови джерел | Claude / backend |
| Робота аналітика, вибір джерел, взаємодія з графом/хронологією, UI експорту | Codex / frontend |

У межах проєкту лише публічні дані й документовані API провайдерів. Не обходити контроль доступу, не збирати дані з авторизованих сторінок і не встановлювати особу за криптоадресою понад публічні мітки провайдера.

## План провайдерів

### P2.1 Certificate Transparency — `crt.sh`

- Сутність: `DOMAIN`.
- Вхід: реєстрований домен, нормалізувати IDN/punycode.
- Вихід: ID сертифікатів, issuer, строк дії, імена `name_value`, ознака wildcard, час запису.
- Похідні сутності: унікальні домени/піддомени зі зв’язком `certificate_covers`.
- Знахідки: прострочений сертифікат, нещодавно вперше побачений піддомен. Початкові записи сертифікатів мають посилання на `crt.sh`.
- API-ключ не потрібен, кешувати за доменом на 24 год і видаляти дублікати імен.

### P2.2 Аналіз публічних криптонотранзакцій

Реалізувати окремі провайдери за єдиним нормалізованим контрактом `CRYPTO_WALLET`.

| Мережа/провайдер | Дані MVP |
|---|---|
| Ethereum / Etherscan | баланс, перекази native/ERC-20, час, хеш транзакції, публічна мітка адреси |
| Bitcoin / Blockstream | баланс/зведення UTXO, транзакції, час, txid |
| TRON / TronGrid або документований публічний API | баланс, перекази, час, ID транзакції |

- Визначати мережу/формат адреси до запиту, не опитувати всіх провайдерів навмання.
- Похідні зв’язки: `sent_to`, `received_from`, `interacted_with`. У payload походження включати ID транзакції, суму, актив і час.
- Публічні мітки на кшталт біржової атрибуції є `provider_label`, а не підтвердженою особою. UI має позначати їх як мітки й показувати джерело/confidence.
- Застосовувати ліміти провайдерів, кеш на 5–15 хв і пагінацію транзакцій.

### P2.3 Соціальний слід — Sherlock/Maigret

- Сутність: `USERNAME`.
- Запускати рушій в ізольованому worker зі строгими лімітами процесу, часу й виходу, лише для документованих публічних сайтів.
- Зберігати позитивні й негативні результати окремо, timeout/error ніколи не є негативним збігом.
- Похідні `SOCIAL_PROFILE` містять канонічний URL і назву платформи, зв’язок `profile_claimed_by` має джерело й confidence.
- UI не повинен стверджувати, що профілі належать одній особі, без підтвердження аналітика.

### P2.4 Threat intelligence і пасивний DNS

| Провайдер | MVP |
|---|---|
| AlienVault OTX | pulses, індикатори, теги, контекст шкідливого ПЗ/сімейства |
| Censys | спостереження хостів/сервісів та історичний DNS лише з документованим API/ключем і лімітами |

- Знахідки містять тип індикатора, URL/посилання на джерело, перше/останнє спостереження й відповідність severity.
- Історичні DNS-зв’язки зберігають `observedFrom`/`observedTo` і не перезаписують поточний DNS.

## Контракт робочої області графа

### Дані

`GET /investigations/:id/graph?depth=1&minConfidence=0.7&from=&to=` повертає.

```ts
type GraphNode = { id: string; label: string; kind: EntityKind; riskScore: number; investigationRefs: Array<{ id: string; title: string; access: 'current' | 'related' }> };
type GraphEdge = { id: string; source: string; target: string; relation: string; confidence: number; source: string; observedAt?: string; payload?: Record<string, unknown> };
type GraphResponse = { nodes: GraphNode[]; edges: GraphEdge[]; paths?: Array<{ nodeIds: string[]; edgeIds: string[] }> };
```

### Операції

- `POST /investigations/:id/graph/path` з body `{ fromId, toId, maxDepth?: number }` → найкоротший шлях BFS з урахуванням доступу користувача.
- `GET /entities/:id/cross-investigations` → лише доступні користувачу кейси, без розкриття назви/ID недоступних.
- `POST /investigations/:id/graph/state` зберігає лише стан розкладки/представлення, не канонічні факти графа.
- `GET /investigations/:id/graph/export?format=svg|png` повертає серверний експорт або підписаний тимчасовий URL. Frontend може експортувати лише видимі зараз дані.

## Контракт хронології

`GET /investigations/:id/timeline?from=&to=&kinds=` повертає незмінні події з cursor-пагінацією.

```ts
type TimelineEvent = {
  id: string;
  occurredAt: string;
  kind: 'DOMAIN_REGISTRATION' | 'CERTIFICATE_OBSERVED' | 'DNS_CHANGE' | 'ONCHAIN_TRANSFER' | 'THREAT_INTEL' | 'FINDING' | 'EVIDENCE_ADDED' | 'ANALYST_ACTION';
  title: string;
  description?: string;
  entityId?: string;
  entityLabel?: string;
  source: string;
  confidence?: number;
  evidenceRefs: string[];
};
```

- Сортувати на сервері за `occurredAt`, використовувати cursor-пагінацію та ISO UTC без помилок часових поясів.
- Зберігати окремо час джерела й час надходження.
- Дії аналітика чітко відрізняються від зовнішніх спостережень.

## Критерії приймання

- Кожен результат провайдера має джерело, час і confidence. Помилки/ліміти провайдера не стають негативними знахідками.
- Міжкейсові повідомлення враховують права доступу.
- Пошук шляху повертає пояснюваний ланцюжок ребер, а не лише підсвічені вузли.
- Експорт графа ніколи не розкриває невидимі чи недоступні дані кейсів.
- Фільтри хронології не змінюють докази/походження подій.
