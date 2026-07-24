# ADR 0003: SSRF-граница и DNS-pinned transport

- Статус: принято
- Дата: 2026-07-24

## Контекст

Crawler получает пользовательские URL. Проверка DNS отдельно от обычного `fetch` не защищает от
DNS rebinding, redirect на внутренний адрес и IPv4-mapped IPv6.

## Решение

Каждый исходный URL и redirect:

1. разбирается стандартным `URL`;
2. ограничивается HTTP/HTTPS, портами 80/443 и отсутствием credentials;
3. резолвится injectable resolver-ом во все A/AAAA;
4. отклоняется, если хотя бы один адрес относится к loopback, private, link-local, multicast,
   unspecified, documentation/reserved/service диапазона или metadata endpoint;
5. загружается Undici dispatcher-ом, соединяющимся с выбранным уже проверенным IP при сохранении
   исходных Host и TLS SNI.

Redirect обрабатывается вручную, максимум десять переходов. Cookies и Authorization не
переносятся. Каждый redirect обязан оставаться в разрешённом crawl scope, а для page fetch
дополнительно проверяется `robots.txt` фактического origin и target path до перехода. Redirect
самого `robots.txt` сохраняет исходный origin и путь `/robots.txt`. Ограничены
connect/headers/body/overall timeout, размер headers, compressed и decompressed body, разрешённые
MIME и глубина/объём sitemap. HTML не исполняется и не отображается как доверенный контент.

`ALLOW_PRIVATE_CRAWL_TARGETS=false` по умолчанию. Исключение разрешено только в development/test и
отклоняется при production startup.

## Последствия

Resolver, dispatcher factory, clock и limits инъецируются. Unit tests не используют реальный DNS и
проверяют redirect hops, rebinding, IPv4/IPv6 и лимиты. Controlled HTTP integration test включает
private-target режим явно.
