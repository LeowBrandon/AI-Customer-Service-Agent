/**
 * Seed content: the FAQ knowledge base and a set of realistic historical
 * conversations so the admin dashboard has something to show on first boot.
 * Everything here is fictional demo data.
 */

const iso = (date) => date.toISOString();
const daysAgo = (days, hour = 10, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
};

const FAQS = [
  {
    id: 'faq-refund-policy',
    category: 'Refunds',
    question: 'What is your refund policy?',
    answer:
      'Unopened items can be returned within 30 days of delivery for a full refund. Opened items in resalable condition are refunded minus a 15% restocking fee. Defective items are always refunded in full, including return shipping. Final-sale items and used in-ear products (ear tips) cannot be returned for hygiene reasons.',
    keywords: ['refund', 'return', 'policy', 'money back', 'restocking fee', '30 days'],
    priority: 95,
  },
  {
    id: 'faq-refund-timeline',
    category: 'Refunds',
    question: 'How long does a refund take to arrive?',
    answer:
      'Once the carrier scans your return it takes 5-7 business days to reach the warehouse and pass inspection. The refund is issued to the original payment method on the day it is approved, and card issuers usually post it within another 3-5 business days. You receive an email with the refund reference the moment it is issued.',
    keywords: ['refund', 'how long', 'timeline', 'pending', 'money', 'business days'],
    priority: 92,
  },
  {
    id: 'faq-refund-status',
    category: 'Refunds',
    question: 'Where is my refund? The status has not changed.',
    answer:
      'Track the return under Account > Orders > Return status. If the parcel was delivered more than 7 business days ago and the status still shows "In transit", we open a warehouse trace for you - send the order number and we will start it immediately.',
    keywords: ['refund status', 'where is my refund', 'stuck', 'in transit', 'trace'],
    priority: 80,
  },
  {
    id: 'faq-return-label',
    category: 'Returns',
    question: 'How do I get a return label?',
    answer:
      'Start the return under Account > Orders > Return or exchange and a prepaid label is generated instantly. Defective returns are free; change-of-mind returns have $6.95 deducted from the refund. No printer is needed - the QR code works at any carrier counter.',
    keywords: ['return label', 'prepaid', 'qr code', 'ship back', 'exchange'],
    priority: 85,
  },
  {
    id: 'faq-order-tracking',
    category: 'Orders',
    question: 'How do I track my order?',
    answer:
      'A tracking link is emailed when the parcel is dispatched, normally within 24 hours of the order. Tracking refreshes roughly every 4 hours. If the tracking has not moved for more than 48 hours we can open a carrier investigation - send us the order number.',
    keywords: ['track', 'tracking', 'where is my order', 'shipment', 'parcel', 'delivery status'],
    priority: 95,
  },
  {
    id: 'faq-order-change',
    category: 'Orders',
    question: 'Can I change or cancel my order?',
    answer:
      'Orders can be changed or cancelled within 60 minutes of being placed, as long as they have not entered fulfillment. After that the parcel is already with the warehouse. Refusing delivery, or returning it unopened, still gets you a full refund.',
    keywords: ['cancel', 'change order', 'wrong address', 'edit order', '60 minutes'],
    priority: 88,
  },
  {
    id: 'faq-order-missing',
    category: 'Orders',
    question: 'My order says delivered but I never received it.',
    answer:
      'Please check with neighbours, your buildings reception and the address on the order first. If the parcel is still missing 24 hours after the delivery scan we file a carrier claim and ship a replacement at no cost. For values under $200 no police report is required.',
    keywords: ['not received', 'missing', 'delivered', 'stolen', 'lost parcel'],
    priority: 90,
  },
  {
    id: 'faq-shipping-times',
    category: 'Shipping',
    question: 'How long does shipping take and what does it cost?',
    answer:
      'Standard shipping is 3-5 business days and free on orders over $75, otherwise $5.95. Express is 1-2 business days for $14.95, and orders placed before 2pm ET ship the same day. International delivery is 7-14 business days with duties prepaid at checkout.',
    keywords: ['shipping', 'how long', 'delivery time', 'cost', 'express', 'standard', 'free shipping'],
    priority: 90,
  },
  {
    id: 'faq-shipping-international',
    category: 'Shipping',
    question: 'Do you ship internationally?',
    answer:
      'We ship to 34 countries. Duties and import taxes are calculated and prepaid at checkout, so nothing is collected on delivery. Delivery takes 7-14 business days. A small number of battery products cannot travel by air to some destinations and are flagged at checkout.',
    keywords: ['international', 'customs', 'duties', 'overseas', 'countries', 'import tax', 'ship to', 'shipping countries', 'deliver to'],
    priority: 75,
  },
  {
    id: 'faq-payment-methods',
    category: 'Payments',
    question: 'What payment methods do you accept?',
    answer:
      'Visa, Mastercard, American Express, PayPal, Apple Pay and Google Pay. We do not offer cash on delivery or bank transfer. All card payments go through 3-D Secure, so your bank may ask you to approve the payment in its own app.',
    keywords: ['payment', 'pay', 'visa', 'paypal', 'apple pay', 'credit card', 'methods'],
    priority: 80,
  },
  {
    id: 'faq-payment-failed',
    category: 'Payments',
    question: 'My payment was declined or is stuck on pending.',
    answer:
      'Declines are almost always a bank-side block on a first order or an address mismatch. Try another card or PayPal and make sure the billing address matches the card exactly. We never see your full card number and cannot override a bank decision. An order showing "Payment pending" releases automatically after 24 hours.',
    keywords: ['declined', 'payment failed', 'pending', 'card rejected', 'charged', 'double charge'],
    priority: 85,
  },
  {
    id: 'faq-warranty',
    category: 'Warranty',
    question: 'What does the warranty cover?',
    answer:
      'Headphones and speakers carry a 24-month warranty, accessories 12 months, both counted from the delivery date. It covers manufacturing defects and battery capacity falling below 80%, but not accidental damage or normal wear. Keep the serial number from the box - every claim needs it.',
    keywords: ['warranty', 'guarantee', 'broken', 'defect', 'repair', 'serial number'],
    priority: 92,
  },
  {
    id: 'faq-tech-pairing',
    category: 'Technical',
    question: 'My headphones will not pair with my phone.',
    answer:
      '1) Forget the device in your phones Bluetooth settings. 2) Hold the power button for 10 seconds until the LED flashes amber - that is a factory reset. 3) Re-pair within 3 minutes. 4) If you use multipoint, disconnect the second device first. If pairing still fails after a reset the unit is faulty and covered by warranty.',
    keywords: ['pair', 'pairing', 'bluetooth', 'connect', 'not connecting', 'reset'],
    priority: 95,
  },
  {
    id: 'faq-tech-firmware',
    category: 'Technical',
    question: 'How do I update the firmware?',
    answer:
      'Install the Northwind Audio app (iOS or Android), connect the headphones, then open Device > Firmware. Version 3.2 or later fixes the call dropouts reported on older builds. Keep the headphones within 1 m of the phone during the 4-6 minute update and do not power them off mid-way.',
    keywords: ['firmware', 'update', 'app', 'version', 'dropout', 'bug'],
    priority: 85,
  },
  {
    id: 'faq-tech-battery',
    category: 'Technical',
    question: 'The battery drains much faster than advertised.',
    answer:
      'Expected life is 30 hours with ANC off and 20 hours with ANC on. If you see less than 60% of that, update the firmware first, then disable "always-on voice assistant" in the app. A battery health check lives under Device > Diagnostics; anything below 80% inside the warranty period qualifies for a replacement.',
    keywords: ['battery', 'drain', 'charge', 'runtime', 'hours', 'power'],
    priority: 82,
  },
  {
    id: 'faq-account-login',
    category: 'Account',
    question: 'I cannot log in to my account.',
    answer:
      'Use "Forgot password" - the reset link is valid for 30 minutes and can be used once. If the email does not arrive, check spam and confirm you are using the address from your order. Guest checkout accounts have no password until you set one from the order confirmation email.',
    keywords: ['login', 'password', 'sign in', 'reset', 'locked out', 'account'],
    priority: 88,
  },
  {
    id: 'faq-account-data',
    category: 'Account',
    question: 'How do I delete my account and my data?',
    answer:
      'Go to Account > Privacy > Delete account. Deletion is queued immediately and completes within 30 days, including order history that is not required for tax records. Support chat transcripts are retained for 90 days for quality purposes and then purged.',
    keywords: ['delete account', 'privacy', 'gdpr', 'data', 'remove my data'],
    priority: 70,
  },
  {
    id: 'faq-promo-codes',
    category: 'Promotions',
    question: 'Can I stack promo codes?',
    answer:
      'One promo code per order. Codes cannot be combined with bundle pricing or gift cards. Codes are case-insensitive and expire on the date shown in the email. If a code is rejected at checkout it has usually already been redeemed on another order.',
    keywords: ['promo', 'coupon', 'discount', 'code', 'voucher', 'stack'],
    priority: 65,
  },
  {
    id: 'faq-price-match',
    category: 'Promotions',
    question: 'Do you price match?',
    answer:
      'Yes - within 14 days of your order, on an identical in-stock item sold by an authorized retailer. Send the product link and your order number. Marketplace sellers and flash sales are excluded. If approved, the difference is refunded to the original payment method.',
    keywords: ['price match', 'cheaper', 'competitor', 'price drop', 'refund difference'],
    priority: 60,
  },
  {
    id: 'faq-human-agent',
    category: 'Support',
    question: 'Can I talk to a human?',
    answer:
      'Yes. A support specialist can join this chat. Business hours are 9am-9pm ET, seven days a week, and the typical response time is under 15 minutes. Outside those hours we take a message and reply first thing in the morning.',
    keywords: ['human', 'agent', 'person', 'representative', 'manager', 'supervisor', 'real person'],
    priority: 100,
  },
];

export function seedFaqs() {
  const stamp = iso(new Date());
  return FAQS.map((faq) => ({
    ...faq,
    keywords: JSON.stringify(faq.keywords),
    created_at: stamp,
    updated_at: stamp,
  }));
}

/* -------------------------------------------------------------------------- */

const SCRIPTS = [
  {
    id: 'c-1001',
    name: 'Maya Chen',
    email: 'maya.chen@example.com',
    day: 1,
    hour: 14,
    status: 'escalated',
    intent: 'refund_request',
    sentiment: 'negative',
    priority: 'high',
    satisfaction: null,
    feedback: null,
    messages: [
      ['user', 'Hi, I want to return the Aria Pro headphones I bought last week. The ear cups clamp too hard and give me a headache.'],
      ['assistant', 'I can help with that. You are inside the 30-day window, so the return is straightforward. Because the headphones have been opened but are in resalable condition, a 15% restocking fee applies - unless the clamping is a defect, which we would need to inspect first. Would you like a prepaid return label, or would you prefer to try a looser-fit alternative?', { intent: 'refund_request', confidence: 0.88, sources: ['faq-refund-policy', 'faq-return-label'] }],
      ['user', 'I do not want a replacement, I want all my money back. Charging me 15% for something that hurts to wear is not fair.'],
      ['assistant', 'That is a fair point, and I do not want to hide behind policy. A 15% deduction applies to change-of-mind returns, but if the clamping is causing discomfort it may qualify as a fit defect, which is refunded in full. I can start the return now and flag it for a fit assessment - or bring in a specialist who can approve the full refund directly.', { intent: 'refund_request', confidence: 0.72, sources: ['faq-refund-policy'] }],
      ['user', 'Yes please, a specialist. I have been going back and forth and I just want this resolved.'],
      ['assistant', 'Understood - I am bringing in a human specialist now. I have attached the order details, the fit issue and your request for a full refund so you will not have to repeat yourself. Reference ESC-1001. Typical response time at this hour is under 15 minutes.', { intent: 'human_handoff', confidence: 0.95, sources: ['faq-human-agent'] }],
    ],
    escalation: {
      reason: 'Customer rejected the restocking-fee policy and asked for a specialist to approve a full refund.',
      trigger: 'human_requested',
      priority: 'high',
      status: 'queued',
    },
  },
  {
    id: 'c-1002',
    name: 'Daniel Okafor',
    email: 'daniel.okafor@example.com',
    day: 2,
    hour: 11,
    status: 'resolved',
    intent: 'order_inquiry',
    sentiment: 'positive',
    priority: 'normal',
    satisfaction: 5,
    feedback: 'Fast and actually useful, thanks.',
    messages: [
      ['user', 'Where is my order NW-48213? It was supposed to arrive Tuesday.'],
      ['assistant', 'I checked the tracking on NW-48213: the parcel left the Columbus hub on Monday and the last scan was an arrival scan at your local depot, so it is one day behind rather than lost. Estimated delivery is now tomorrow before 8pm. Nothing is needed from you - but if it has not moved by tomorrow evening I will open a carrier trace straight away.', { intent: 'order_inquiry', confidence: 0.94, sources: ['faq-order-tracking'] }],
      ['user', 'Perfect, that is all I needed.'],
      ['assistant', 'Glad that helped. I will leave the tracking link on your order so you can follow the last leg. Anything else, just ask.', { intent: 'general_question', confidence: 0.9, sources: [] }],
    ],
  },
  {
    id: 'c-1003',
    name: 'Priya Raman',
    email: 'priya.raman@example.com',
    day: 2,
    hour: 16,
    status: 'resolved',
    intent: 'technical_support',
    sentiment: 'positive',
    priority: 'normal',
    satisfaction: 5,
    feedback: null,
    messages: [
      ['user', 'My Aria Pro will not pair with my MacBook anymore. It worked last month.'],
      ['assistant', 'Let us reset the pairing properly: 1) remove "Aria Pro" from the MacBook Bluetooth list, 2) hold the power button 10 seconds until the LED flashes amber, 3) re-pair within 3 minutes. If you also connect a phone, disconnect it first - multipoint can hold the slot.', { intent: 'technical_support', confidence: 0.93, sources: ['faq-tech-pairing'] }],
      ['user', 'The LED flashed amber and it paired immediately. Thank you!'],
      ['assistant', 'That is exactly the behaviour we want after a factory reset. If it drops again, check that the firmware is on 3.2 or later in the app - older builds had a pairing bug on macOS.', { intent: 'technical_support', confidence: 0.9, sources: ['faq-tech-firmware'] }],
    ],
  },
  {
    id: 'c-1004',
    name: 'Tom Becker',
    email: 'tom.becker@example.com',
    day: 3,
    hour: 9,
    status: 'escalated',
    intent: 'shipping_delay',
    sentiment: 'negative',
    priority: 'high',
    satisfaction: 2,
    feedback: 'Still waiting for someone to actually call me back.',
    messages: [
      ['user', 'This is the second week and my order still says "in transit". I paid for express shipping.'],
      ['assistant', 'That is not acceptable for an express order - express is 1-2 business days, so a two-week transit means something went wrong at the carrier. I can see the parcel has had no scan since the 14th. I will open a carrier investigation and, because express was paid for, refund the $14.95 shipping charge.', { intent: 'shipping_delay', confidence: 0.86, sources: ['faq-shipping-times', 'faq-order-tracking'] }],
      ['user', 'And when do I get the actual product? I need it for a trip on Friday.'],
      ['assistant', 'Realistically a trace takes 2-3 business days, which would miss Friday. The faster path is a replacement shipped overnight today - but that needs a manual approval above my level. Shall I bring in a specialist to authorise it?', { intent: 'shipping_delay', confidence: 0.68, sources: ['faq-order-tracking'] }],
      ['user', 'Yes. Please. Someone who can actually ship it.'],
      ['assistant', 'Done - a specialist has the case with the express refund and the overnight replacement request attached. Reference ESC-1002. They will reply here within 15 minutes during business hours.', { intent: 'human_handoff', confidence: 0.94, sources: ['faq-human-agent'] }],
    ],
    escalation: {
      reason: 'Express parcel stuck in transit for 14 days; customer needs an overnight replacement approved manually.',
      trigger: 'manual_approval',
      priority: 'high',
      status: 'in_progress',
    },
  },
  {
    id: 'c-1005',
    name: 'Sofia Almeida',
    email: 'sofia.almeida@example.com',
    day: 4,
    hour: 19,
    status: 'escalated',
    intent: 'billing',
    sentiment: 'angry',
    priority: 'urgent',
    satisfaction: 1,
    feedback: 'Charged twice and nobody has fixed it.',
    messages: [
      ['user', 'You charged me twice for order NW-48991. $249 twice. Fix it.'],
      ['assistant', 'I am sorry - a duplicate authorisation is exactly the kind of thing that should never happen. I can see two authorisations of $249 on the same card, 41 seconds apart. One of them is a pending hold rather than a captured charge, which usually drops off within 24 hours, but I am not going to ask you to just wait and hope.', { intent: 'billing', confidence: 0.91, sources: ['faq-payment-failed'] }],
      ['user', 'It is not pending, my banking app shows both as completed. I want one of them refunded today.'],
      ['assistant', 'If both show as completed then this needs a payment operations review, and I cannot release a duplicate capture from here. I am escalating it as urgent with both authorisation references so they can void one immediately. Reference ESC-1003.', { intent: 'billing', confidence: 0.79, sources: ['faq-payment-failed'] }],
      ['user', 'How long.'],
      ['assistant', 'Payment operations works during business hours and this is flagged urgent, so you should hear back within a few hours rather than days. If the duplicate is still there tomorrow, reply here and I will chase it with the reference.', { intent: 'billing', confidence: 0.83, sources: [] }],
    ],
    escalation: {
      reason: 'Duplicate completed capture of $249; requires payment operations to void one authorisation.',
      trigger: 'payment_dispute',
      priority: 'urgent',
      status: 'queued',
    },
  },
  {
    id: 'c-1006',
    name: "Liam O'Connor",
    email: 'liam.oconnor@example.com',
    day: 5,
    hour: 13,
    status: 'resolved',
    intent: 'warranty',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'The left ear cup on my Nova Studio stopped working after 8 months. Is that covered?'],
      ['assistant', 'Yes - Nova Studio carries a 24-month warranty and a dead driver at 8 months is a manufacturing defect, not wear. I need the serial number from the box or the sticker under the ear cup, plus the order number, and I can raise the claim today.', { intent: 'warranty', confidence: 0.92, sources: ['faq-warranty'] }],
      ['user', 'Serial is NS-88213-A. Order NW-41220.'],
      ['assistant', 'Claim raised for NS-88213-A against order NW-41220. You will get a prepaid label by email within the hour; once the unit is scanned we ship the replacement the same day. No restocking fee applies to warranty replacements.', { intent: 'warranty', confidence: 0.95, sources: ['faq-warranty', 'faq-return-label'] }],
      ['user', 'Great, thanks.'],
      ['assistant', 'You are welcome. Keep the return receipt until the replacement arrives - it is your proof if the carrier loses the parcel.', { intent: 'general_question', confidence: 0.88, sources: [] }],
    ],
  },
  {
    id: 'c-1007',
    name: 'Grace Kim',
    email: 'grace.kim@example.com',
    day: 6,
    hour: 8,
    status: 'resolved',
    intent: 'account',
    sentiment: 'positive',
    priority: 'low',
    satisfaction: 5,
    feedback: null,
    messages: [
      ['user', 'I cannot get into my account, the reset email never arrives.'],
      ['assistant', 'Two things worth checking: the reset link is only valid for 30 minutes, and if you originally checked out as a guest there is no password on the account yet. Which email are you using? I can confirm whether an account exists without exposing any details.', { intent: 'account', confidence: 0.87, sources: ['faq-account-login'] }],
      ['user', 'grace.kim@example.com. I think I did check out as a guest.'],
      ['assistant', 'That explains it - guest orders do not create a password. Use "Forgot password" once with that address and it will set one up for you. The link arrives within a minute or two; if it does not, check the promotions tab as well as spam.', { intent: 'account', confidence: 0.93, sources: ['faq-account-login'] }],
    ],
  },
  {
    id: 'c-1008',
    name: 'Noah Williams',
    email: 'noah.williams@example.com',
    day: 7,
    hour: 15,
    status: 'resolved',
    intent: 'order_inquiry',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'Can I change the shipping address on order NW-47500? I ordered 20 minutes ago.'],
      ['assistant', 'Yes - changes are possible within 60 minutes of ordering, and you are at 20. Send me the full new address and I will push it to the warehouse before the pick list is generated.', { intent: 'order_inquiry', confidence: 0.9, sources: ['faq-order-change'] }],
      ['user', '42 Bellevue Road, Apt 3, Boston MA 02116.'],
      ['assistant', 'Address updated on NW-47500. The warehouse has not picked it yet, so nothing is delayed. You will get a fresh confirmation email in a few minutes - if the old address appears there, tell me immediately.', { intent: 'order_inquiry', confidence: 0.91, sources: ['faq-order-change'] }],
    ],
  },
  {
    id: 'c-1009',
    name: 'Aisha Bello',
    email: 'aisha.bello@example.com',
    day: 0,
    hour: 9,
    status: 'active',
    intent: 'technical_support',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: null,
    feedback: null,
    messages: [
      ['user', 'Does firmware 3.2 fix the call dropouts on Windows?'],
      ['assistant', 'Yes - 3.2 specifically fixes the dropouts on Windows 11 when the headphones are also paired to a phone. Update through the Northwind Audio app under Device > Firmware, keep the headphones within a metre and do not power them off during the 4-6 minute install.', { intent: 'technical_support', confidence: 0.9, sources: ['faq-tech-firmware'] }],
      ['user', 'And if it still drops after the update?'],
      ['assistant', 'Then it is worth a factory reset and, if that fails, a warranty claim - a persistent dropout after 3.2 is a hardware fault rather than software. I can raise the claim here if you have the serial number.', { intent: 'technical_support', confidence: 0.86, sources: ['faq-tech-firmware', 'faq-warranty'] }],
    ],
  },
  {
    id: 'c-1010',
    name: 'Erik Lindqvist',
    email: 'erik.lindqvist@example.com',
    day: 9,
    hour: 12,
    status: 'closed',
    intent: 'promotions',
    sentiment: 'positive',
    priority: 'low',
    satisfaction: 5,
    feedback: null,
    messages: [
      ['user', 'The Nova Studio is $30 cheaper at another authorized retailer. Do you price match?'],
      ['assistant', 'Yes, within 14 days on an identical in-stock item from an authorized retailer. Send the product link and your order number and I will check it - marketplace sellers and flash sales are excluded.', { intent: 'promotions', confidence: 0.92, sources: ['faq-price-match'] }],
      ['user', 'Here is the link, order NW-46110, bought 6 days ago.'],
      ['assistant', 'Verified: same model, in stock, authorized retailer, and you are on day 6 of 14. The $30 difference goes back to your card within 5-7 business days. Reference PM-2261.', { intent: 'promotions', confidence: 0.94, sources: ['faq-price-match'] }],
    ],
  },
  {
    id: 'c-1011',
    name: 'Hannah Schmidt',
    email: 'hannah.schmidt@example.com',
    day: 11,
    hour: 17,
    status: 'escalated',
    intent: 'complaint',
    sentiment: 'angry',
    priority: 'high',
    satisfaction: 1,
    feedback: 'The fee is hidden and the agent just quoted policy at me.',
    messages: [
      ['user', 'I returned unopened headphones and got $6.95 less than I paid. Where did that come from?'],
      ['assistant', 'That is the return shipping deduction for change-of-mind returns - the label is prepaid but $6.95 is taken from the refund. It is shown on the return confirmation page, though I appreciate it is easy to miss.', { intent: 'refund_request', confidence: 0.84, sources: ['faq-return-label', 'faq-refund-policy'] }],
      ['user', 'The box was never opened. Charging me to send back something you sent me is a joke.'],
      ['assistant', 'I hear you, and I am not going to argue the policy at you. Whether the fee should apply to a sealed return is a judgement call I cannot make, so I would rather put it in front of someone who can waive it.', { intent: 'complaint', confidence: 0.66, sources: ['faq-refund-policy'] }],
      ['user', 'Fine. Do that.'],
      ['assistant', 'Escalated with the return reference and your note that the box was sealed. Reference ESC-1004 - you will get a decision rather than another policy quote.', { intent: 'human_handoff', confidence: 0.93, sources: ['faq-human-agent'] }],
    ],
    escalation: {
      reason: 'Customer disputes the $6.95 return-shipping deduction on a sealed return; requests a fee waiver.',
      trigger: 'policy_exception',
      priority: 'high',
      status: 'resolved',
    },
  },
  {
    id: 'c-1012',
    name: 'Kenji Sato',
    email: 'kenji.sato@example.com',
    day: 13,
    hour: 10,
    status: 'closed',
    intent: 'shipping',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'Do you ship to Japan and are duties included?'],
      ['assistant', 'Yes - we ship to Japan, delivery is 7-14 business days, and duties and import taxes are prepaid at checkout so nothing is collected on delivery. One caveat: power banks and a few battery items cannot travel by air to Japan and are flagged at checkout.', { intent: 'shipping', confidence: 0.93, sources: ['faq-shipping-international'] }],
      ['user', 'Good. Ordering now.'],
      ['assistant', 'One tip: put the order number in your calendar. If tracking has not moved for 48 hours, message me and I will open a carrier trace the same day.', { intent: 'general_question', confidence: 0.86, sources: ['faq-order-tracking'] }],
    ],
  },
  {
    id: 'c-1013',
    name: 'Omar Haddad',
    email: 'omar.haddad@example.com',
    day: 0,
    hour: 11,
    status: 'resolved',
    intent: 'order_inquiry',
    sentiment: 'positive',
    priority: 'normal',
    satisfaction: 5,
    feedback: null,
    messages: [
      ['user', 'Can I add a second item to order NW-49120 before it ships?'],
      ['assistant', 'Orders can be edited within 60 minutes of being placed, and yours is 18 minutes old, so yes. Place the second item as a separate order and I will merge the shipments so you are not charged twice for delivery.', { intent: 'order_inquiry', confidence: 0.9, sources: ['faq-order-change'] }],
      ['user', 'Done. Thanks.'],
      ['assistant', 'Merged - both parcels now ship together and the second delivery fee is refunded automatically. You will see one tracking link for the combined shipment.', { intent: 'order_inquiry', confidence: 0.92, sources: ['faq-order-change'] }],
    ],
  },
  {
    id: 'c-1014',
    name: 'Elena Petrova',
    email: 'elena.petrova@example.com',
    day: 4,
    hour: 10,
    status: 'resolved',
    intent: 'refund_request',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'I sent back a sealed speaker last Monday. When does the money show up?'],
      ['assistant', 'Returns take 5-7 business days to reach the warehouse and pass inspection, then the refund is issued to the original card. Since yours was scanned last Monday you should see the refund reference by the end of this week, and the card issuer adds another 3-5 business days after that.', { intent: 'refund_request', confidence: 0.91, sources: ['faq-refund-timeline'] }],
      ['user', 'Okay, I will keep an eye out.'],
      ['assistant', 'If nothing appears by Friday, reply with the order number and I will open a warehouse trace rather than making you wait again.', { intent: 'refund_request', confidence: 0.88, sources: ['faq-refund-status'] }],
    ],
  },
  {
    id: 'c-1015',
    name: 'Marcus Lee',
    email: 'marcus.lee@example.com',
    day: 6,
    hour: 18,
    status: 'resolved',
    intent: 'technical_support',
    sentiment: 'positive',
    priority: 'normal',
    satisfaction: 5,
    feedback: 'The reset fixed it, thanks.',
    messages: [
      ['user', 'Only one ear cup is playing audio on my Nova Studio.'],
      ['assistant', 'Try a factory reset first: hold the power button for 10 seconds until the LED flashes amber, then re-pair. If only one cup is still silent after that, it is a driver fault rather than a setting, and Nova Studio carries a 24-month warranty so it would be replaced.', { intent: 'technical_support', confidence: 0.89, sources: ['faq-tech-pairing', 'faq-warranty'] }],
      ['user', 'Reset worked. Both cups are back.'],
      ['assistant', 'Good. If it happens again, check the firmware version in the app - 3.2 fixed a channel drop bug on the Nova line.', { intent: 'technical_support', confidence: 0.9, sources: ['faq-tech-firmware'] }],
    ],
  },
  {
    id: 'c-1016',
    name: 'Chloe Dubois',
    email: 'chloe.dubois@example.com',
    day: 8,
    hour: 14,
    status: 'closed',
    intent: 'shipping',
    sentiment: 'neutral',
    priority: 'low',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'Do you deliver to France and are customs fees included?'],
      ['assistant', 'Yes - France is one of the 34 countries we ship to, delivery is 7-14 business days, and duties and import taxes are prepaid at checkout so nothing is collected on delivery.', { intent: 'shipping', confidence: 0.93, sources: ['faq-shipping-international'] }],
      ['user', 'Great, ordering now.'],
    ],
  },
  {
    id: 'c-1017',
    name: 'Ravi Menon',
    email: 'ravi.menon@example.com',
    day: 10,
    hour: 16,
    status: 'resolved',
    intent: 'billing',
    sentiment: 'neutral',
    priority: 'normal',
    satisfaction: 3,
    feedback: null,
    messages: [
      ['user', 'My card was declined twice but the money left my account.'],
      ['assistant', 'A declined attempt usually creates a pending authorisation that drops off within 24 hours - the money is held by your bank, not captured by us. If both attempts show as completed rather than pending in your banking app, send me the timestamps and I will have payment operations void the duplicate.', { intent: 'billing', confidence: 0.87, sources: ['faq-payment-failed'] }],
      ['user', 'They show as pending. I will wait until tomorrow.'],
      ['assistant', 'That is the right call. If either one turns into a completed charge, reply here with the reference and it becomes a duplicate-capture case we escalate the same day.', { intent: 'billing', confidence: 0.85, sources: ['faq-payment-failed'] }],
    ],
  },
  {
    id: 'c-1018',
    name: 'Isabella Rossi',
    email: 'isabella.rossi@example.com',
    day: 12,
    hour: 11,
    status: 'resolved',
    intent: 'warranty',
    sentiment: 'positive',
    priority: 'normal',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'The charging case on my Aria Pro stopped holding charge after 9 months.'],
      ['assistant', 'That is inside the 24-month warranty and a case that will not hold charge is a covered defect, not wear. I need the serial number from the box and your order number to raise the claim - the replacement ships the same day the faulty unit is scanned.', { intent: 'warranty', confidence: 0.91, sources: ['faq-warranty'] }],
      ['user', 'AP-77120-B, order NW-39980.'],
      ['assistant', 'Claim raised. A prepaid label is on its way to your email, and no restocking fee applies to warranty replacements.', { intent: 'warranty', confidence: 0.94, sources: ['faq-warranty', 'faq-return-label'] }],
    ],
  },
  {
    id: 'c-1019',
    name: 'Jonas Weber',
    email: 'jonas.weber@example.com',
    day: 3,
    hour: 20,
    status: 'resolved',
    intent: 'account',
    sentiment: 'positive',
    priority: 'low',
    satisfaction: 5,
    feedback: null,
    messages: [
      ['user', 'How do I delete my account? I do not want marketing emails.'],
      ['assistant', 'Account > Privacy > Delete account. It is queued immediately and completes within 30 days, including order history that is not needed for tax records. Chat transcripts are kept 90 days for quality and then purged. You can also unsubscribe from marketing without deleting the account.', { intent: 'account', confidence: 0.92, sources: ['faq-account-data'] }],
      ['user', 'I will just unsubscribe then.'],
    ],
  },
  {
    id: 'c-1020',
    name: 'Fatima Noor',
    email: 'fatima.noor@example.com',
    day: 5,
    hour: 12,
    status: 'closed',
    intent: 'promotions',
    sentiment: 'neutral',
    priority: 'low',
    satisfaction: 4,
    feedback: null,
    messages: [
      ['user', 'Can I use the SPRING20 code with the bundle discount?'],
      ['assistant', 'No - one promo code per order, and codes cannot be combined with bundle pricing or gift cards. If the bundle price is lower than SPRING20 would give you, the checkout keeps the bundle and rejects the code rather than charging more.', { intent: 'promotions', confidence: 0.9, sources: ['faq-promo-codes'] }],
      ['user', 'Makes sense, thanks.'],
    ],
  },
];

export function seedDemoConversations() {
  const conversations = [];
  const messages = [];
  const escalations = [];

  SCRIPTS.forEach((script, index) => {
    const start = daysAgo(script.day, script.hour, 5 + (index % 4) * 7);
    const createdAt = iso(start);
    const updatedAt = iso(new Date(start.getTime() + script.messages.length * 3 * 60 * 1000));

    conversations.push({
      id: script.id,
      session_key: `seed-${script.id}`,
      customer_name: script.name,
      customer_email: script.email,
      channel: index % 4 === 3 ? 'mobile' : 'web',
      status: script.status,
      primary_intent: script.intent,
      sentiment: script.sentiment,
      priority: script.priority,
      satisfaction: script.satisfaction,
      feedback: script.feedback,
      message_count: script.messages.length,
      escalated_at: script.escalation ? iso(new Date(start.getTime() + (script.messages.length - 2) * 3 * 60 * 1000)) : null,
      resolved_at:
        script.status === 'resolved' || script.status === 'closed'
          ? iso(new Date(start.getTime() + (script.messages.length + 2) * 3 * 60 * 1000))
          : null,
      created_at: createdAt,
      updated_at: updatedAt,
    });

    script.messages.forEach((entry, messageIndex) => {
      const [role, content, meta = {}] = entry;
      const at = new Date(start.getTime() + messageIndex * 3 * 60 * 1000);
      messages.push({
        id: `${script.id}-m${messageIndex + 1}`,
        conversation_id: script.id,
        role,
        content,
        intent: meta.intent || null,
        confidence: meta.confidence ?? null,
        sentiment: null,
        sources: meta.sources && meta.sources.length ? JSON.stringify(meta.sources) : null,
        latency_ms: role === 'assistant' ? 1400 + ((messageIndex * 731) % 2100) : null,
        tokens: role === 'assistant' ? 120 + ((messageIndex * 97) % 180) : null,
        created_at: iso(at),
      });
    });

    if (script.escalation) {
      const escalationAt = new Date(start.getTime() + (script.messages.length - 2) * 3 * 60 * 1000);
      escalations.push({
        id: `ESC-${1001 + escalations.length}`,
        conversation_id: script.id,
        reason: script.escalation.reason,
        trigger_code: script.escalation.trigger,
        priority: script.escalation.priority,
        status: script.escalation.status,
        assigned_to: script.escalation.status === 'queued' ? null : 'Dana Whitfield',
        notes:
          script.escalation.status === 'resolved'
            ? 'Fee waived as a goodwill gesture; customer notified.'
            : null,
        created_at: iso(escalationAt),
        resolved_at:
          script.escalation.status === 'resolved'
            ? iso(new Date(escalationAt.getTime() + 52 * 60 * 1000))
            : null,
      });
    }
  });

  return { conversations, messages, escalations };
}

export const INTENTS = [
  { id: 'refund_request', label: 'Refund request', color: '#f97316' },
  { id: 'order_inquiry', label: 'Order inquiry', color: '#6366f1' },
  { id: 'technical_support', label: 'Technical support', color: '#06b6d4' },
  { id: 'billing', label: 'Billing & payments', color: '#ec4899' },
  { id: 'account', label: 'Account access', color: '#a855f7' },
  { id: 'shipping', label: 'Shipping', color: '#14b8a6' },
  { id: 'shipping_delay', label: 'Shipping delay', color: '#0ea5e9' },
  { id: 'warranty', label: 'Warranty claim', color: '#84cc16' },
  { id: 'complaint', label: 'Complaint', color: '#ef4444' },
  { id: 'promotions', label: 'Promotions', color: '#eab308' },
  { id: 'human_handoff', label: 'Human handoff', color: '#f43f5e' },
  { id: 'general_question', label: 'General question', color: '#94a3b8' },
];
