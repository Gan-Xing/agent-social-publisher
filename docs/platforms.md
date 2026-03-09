# Platforms

## Final Target Platform Set

The current target media matrix is:

- X
- TikTok
- Douyin
- Xiaohongshu
- Bilibili
- Weibo
- Baijiahao
- WeChat Official Account
- WeChat Channels
- Xueqiu

## Why These Platforms

- `X`: strong for global developer and builder distribution
- `TikTok`: short-video reach outside China
- `Douyin`: short-video reach inside China
- `Xiaohongshu`: strong discovery for creator and product content
- `Bilibili`: stronger shelf life for technical or educational video
- `Weibo`: broad public distribution and repost dynamics
- `Baijiahao`: SEO and search-driven China traffic
- `WeChat Official Account`: long-form owned audience
- `WeChat Channels`: private-traffic amplification and video reach
- `Xueqiu`: worth supporting if finance or market-facing content matters

## Content Modes

The system must support at least two universal content modes:

- text and image publishing
- video publishing

Later we can add:

- thread or carousel splitting
- long-form article publishing
- cross-platform asset transforms

## MVP Platform Set

The first implementation set should be:

- X
- Xiaohongshu
- Douyin
- Bilibili
- Weibo

## Why These Are The MVP

- they cover both global and Chinese distribution
- they force us to handle both text/image and video use cases
- they likely require more than one connector style
- they are enough to validate the AI-first publishing contract

## Deferred Platforms

These should be designed for, but can be integrated later:

- TikTok
- Baijiahao
- WeChat Official Account
- WeChat Channels
- Xueqiu

## Connector Expectations

Expected connector path by platform:

- `X`: official API first
- `TikTok`: official API where possible
- `Douyin`: browser automation first
- `Xiaohongshu`: browser automation or extension bridge first
- `Bilibili`: browser automation first
- `Weibo`: API or automation depending account type and publish path
- `Baijiahao`: automation first
- `WeChat Official Account`: API if possible for article flows, otherwise controlled automation
- `WeChat Channels`: automation first
- `Xueqiu`: automation first
