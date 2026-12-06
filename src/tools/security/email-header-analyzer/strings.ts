import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/email-header-analyzer', {
  inputLabel: 'Email headers',
  placeholder:
    'Received: from mail.example.org (mail.example.org [192.0.2.10])\n  by mx.example.net with ESMTPS id 4F2;\n  Tue, 3 Nov 2026 09:02:03 +0000\nFrom: …',
  fileTitle: 'Or open an .eml file',
  resultTitle: 'Delivery',
  emptyHint:
    'Paste the full headers of a message (“Show original” in Gmail, “View message source” in Outlook or Apple Mail), or open a saved .eml file.',
  sample:
    'Delivered-To: dana@example.net\nReceived: by 2002:a05:7300:1234 with SMTP id k20csp112233dyb;\n        Tue, 3 Nov 2026 01:02:09 -0800 (PST)\nARC-Authentication-Results: i=1; mx.example.net;\n       dkim=pass header.i=@example.org header.s=mail2026 header.b=Qm9vb2;\n       spf=pass (example.net: domain of news@example.org designates 192.0.2.10 as permitted sender) smtp.mailfrom=news@example.org;\n       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=example.org\nReturn-Path: <bounce+4821@mailer.example.org>\nReceived: from mail.example.org (mail.example.org. [192.0.2.10])\n        by mx.example.net with ESMTPS id a1si5512345ejb.410.2026.11.03.01.02.08\n        for <dana@example.net>\n        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);\n        Tue, 03 Nov 2026 01:02:08 -0800 (PST)\nAuthentication-Results: mx.example.net;\n       dkim=pass header.i=@example.org header.s=mail2026 header.b=Qm9vb2;\n       spf=pass (example.net: domain of news@example.org designates 192.0.2.10 as permitted sender) smtp.mailfrom=news@example.org;\n       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=example.org\nReceived: from app-07.internal.example.org (app-07.internal.example.org [10.4.0.7])\n        by mail.example.org (Postfix) with ESMTP id 9C1F2E0041\n        for <dana@example.net>; Tue,  3 Nov 2026 09:01:58 +0000 (UTC)\nDKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.org; s=mail2026;\n        h=from:to:subject:date:message-id; bh=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=;\n        b=Qm9vb2ZhbGxiYWNr\nFrom: =?UTF-8?Q?Caf=C3=A9_Weekly?= <news@example.org>\nTo: dana@example.net\nSubject: =?UTF-8?B?WW91ciBOb3ZlbWJlciDimJUgdXBkYXRl?=\nDate: Tue, 3 Nov 2026 09:01:57 +0000\nMessage-ID: <20261103090157.4821@example.org>\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8',

  empty: 'Paste the headers of a message first.',
  noHeaders:
    'No email headers found. Paste the message source from the start, where lines look like “Received: …” and “From: …”.',

  hops: 'Hops',
  totalTime: 'Delivery time',
  spf: 'SPF',
  dkim: 'DKIM',
  dmarc: 'DMARC',
  notChecked: 'not recorded',
  message: 'Message',
  from: 'From',
  to: 'To',
  cc: 'Cc',
  replyTo: 'Reply-To',
  returnPath: 'Return-Path',
  subject: 'Subject',
  date: 'Date',
  messageId: 'Message-ID',
  mailer: 'Sent with',
  route: 'Route, oldest hop first',
  colHop: '#',
  colFrom: 'From',
  colBy: 'By',
  colWith: 'With',
  colTime: 'Received (UTC)',
  colDelay: 'Delay',
  unknownTime: 'unknown',
  authTitle: 'Authentication results',
  colSource: 'Recorded by',
  colMethod: 'Check',
  colResult: 'Result',
  colDetail: 'Detail',
  arcSource: (instance: string, server: string) => `${server} (ARC ${instance})`,
  receivedSpfSource: 'Received-SPF',
  signaturesTitle: 'DKIM signatures',
  colDomain: 'Domain',
  colSelector: 'Selector',
  colAlgorithm: 'Algorithm',

  seconds: (n: number) => `${n} s`,
  minutes: (m: number, sec: number) => `${m} min ${sec} s`,
  hours: (h: number, m: number) => `${h} h ${m} min`,
  days: (d: number, h: number) => `${d} d ${h} h`,
  negative: (delay: string) => `−${delay}`,

  summary: (hops: number, time: string) => `${pluralize(hops, 'hop')}, delivered in ${time}.`,
  summaryNoTime: (hops: number) =>
    `${pluralize(hops, 'hop')}; the delivery time could not be worked out.`,
  noHops: 'No Received headers: this is not the full set of headers a delivered message carries.',
  authFailed: (checks: string) => `${checks} failed for this message. Treat it with suspicion.`,
  authWeak: (checks: string) => `${checks} did not pass cleanly.`,
  authPassed: 'SPF, DKIM and DMARC all passed at the receiving server.',
  trustNote:
    'Only the Authentication-Results and Received lines added by your own provider can be trusted. Lines further down were written by servers the sender controls and can be forged.',
  replyToDiffers: (reply: string, from: string) =>
    `Replies go to ${reply}, a different domain from the sender (${from}). Phishing often does this.`,
  returnPathDiffers: (bounce: string, from: string) =>
    `Bounces go to ${bounce}, not ${from}. That is normal for newsletters and mailing services.`,
  clockSkew:
    'A hop seems to have arrived before the one before it. The servers’ clocks disagree, so delays involving it are not reliable.',
  partialFile: 'Only the first megabyte of the file was read: email headers always come first.',
});
