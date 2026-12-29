import type { Lang } from '@irl/shared';

/** Hand-written copy for city and category landing pages. Each page says something of its own; nothing is generated filler. */

type Pair = Record<Lang, string>;

const CITY_INTRO: Record<string, Pair> = {
  blr: {
    en: 'Bengaluru plans start late and run long: filter coffee in Basavanagudi, a gig in Indiranagar, a sunrise walk in Cubbon Park. See what is on and who is going.',
    hi: 'बेंगलुरु में प्लान देर से शुरू होते हैं और देर तक चलते हैं: बसवनगुड़ी की फ़िल्टर कॉफ़ी, इंदिरानगर का कोई गिग, कब्बन पार्क में सुबह की सैर। देखिए क्या चल रहा है और कौन जा रहा है।',
  },
  bom: {
    en: 'Mumbai runs on local trains and last-minute plans. Catch the breeze on Marine Drive, a play at Prithvi or a comedy set in Bandra, then bring your people.',
    hi: 'मुंबई लोकल ट्रेन और आख़िरी वक़्त के प्लान पर चलती है। मरीन ड्राइव की हवा, पृथ्वी का नाटक या बांद्रा का कॉमेडी शो चुनिए, फिर अपने लोगों को साथ ले चलिए।',
  },
  del: {
    en: 'From Old Delhi food walks to Gurugram taprooms and Noida markets, the NCR has room for every kind of weekend. Pick a side of town and go.',
    hi: 'पुरानी दिल्ली की खाने-पीने वाली गलियों से गुरुग्राम के टैपरूम और नोएडा के बाज़ारों तक, NCR में हर तरह के वीकेंड की जगह है। अपना इलाक़ा चुनिए और निकल पड़िए।',
  },
  hyd: {
    en: 'Irani chai by the Charminar, lake evenings at Hussain Sagar and late nights in Jubilee Hills: Hyderabad makes plans easy. See what friends are up to.',
    hi: 'चारमीनार के पास ईरानी चाय, हुसैन सागर की शामें और जुबली हिल्स की रातें: हैदराबाद में प्लान बनाना आसान है। देखिए आपके दोस्त क्या कर रहे हैं।',
  },
  pnq: {
    en: 'Pune balances college energy with slow hill mornings. Trek before breakfast, wander Camp in the evening and catch a gig in Koregaon Park.',
    hi: 'पुणे में कॉलेज की रौनक भी है और पहाड़ियों की सुकून भरी सुबहें भी। नाश्ते से पहले ट्रेक, शाम को कैंप की सैर और कोरेगाँव पार्क का कोई गिग।',
  },
  maa: {
    en: 'Marina mornings, sabha evenings and filter coffee in Mylapore: Chennai keeps a rhythm of its own. Find your next plan by the sea.',
    hi: 'मरीना की सुबहें, सभाओं की शामें और मायलापुर की फ़िल्टर कॉफ़ी: चेन्नई की अपनी लय है। समंदर किनारे अपना अगला प्लान ढूँढ़िए।',
  },
  ccu: {
    en: 'Adda is a Kolkata sport. Find the cafes, bookshops, galleries and river walks where good conversations start, then turn them into plans.',
    hi: 'अड्डा कोलकाता का पसंदीदा शौक़ है। वे कैफ़े, किताबों की दुकानें, गैलरी और नदी किनारे की सैर ढूँढ़िए जहाँ अच्छी बातें शुरू होती हैं, और उन्हें प्लान बनाइए।',
  },
  amd: {
    en: 'Riverfront strolls on the Sabarmati, heritage walks through the old pols and late-night food streets: Ahmedabad does evenings well. See where people are heading.',
    hi: 'साबरमती रिवरफ़्रंट की सैर, पुराने पोलों की हेरिटेज वॉक और देर रात की खाऊ गलियाँ: अहमदाबाद की शामें ख़ास होती हैं। देखिए लोग कहाँ जा रहे हैं।',
  },
};

const CATEGORY_COPY: Record<string, { title: Pair; intro: Pair }> = {
  'music-concerts': {
    title: { en: 'Concerts and live music', hi: 'कॉन्सर्ट और लाइव म्यूज़िक' },
    intro: { en: 'Live bands, club nights and concerts in {city}, from small rooms to big stages.', hi: '{city} के लाइव बैंड, क्लब नाइट और कॉन्सर्ट, छोटे ठिकानों से बड़े मंच तक।' },
  },
  nightlife: {
    title: { en: 'Nightlife', hi: 'नाइटलाइफ़' },
    intro: { en: 'Where {city} goes after dark: pubs, breweries, DJ nights and late tables.', hi: 'अँधेरा होते ही {city} कहाँ जाता है: पब, ब्रुअरी, डीजे नाइट और देर रात की महफ़िलें।' },
  },
  'food-cafes': {
    title: { en: 'Food and cafes', hi: 'खाना-पीना और कैफ़े' },
    intro: { en: 'Cafes, food walks, brunches and pop-ups worth crossing {city} for.', hi: '{city} के कैफ़े, फ़ूड वॉक, ब्रंच और पॉप-अप, जिनके लिए पूरा शहर पार करना बनता है।' },
  },
  comedy: {
    title: { en: 'Comedy shows', hi: 'कॉमेडी शो' },
    intro: { en: 'Stand-up, improv and open mics in {city}. Bring the friends who laugh loudest.', hi: '{city} में स्टैंड-अप, इम्प्रोव और ओपन माइक। खुलकर हँसने वाले दोस्त साथ लाइए।' },
  },
  'sports-fitness': {
    title: { en: 'Sports and fitness', hi: 'खेल और फ़िटनेस' },
    intro: { en: 'Runs, rides, courts and classes in {city} for every level.', hi: '{city} में दौड़, साइकिल राइड, कोर्ट और क्लास, हर स्तर के लिए।' },
  },
  'tech-startups': {
    title: { en: 'Tech and startup meetups', hi: 'टेक और स्टार्टअप मीटअप' },
    intro: { en: 'Meetups, demo nights and hack days where the builders of {city} compare notes.', hi: 'मीटअप, डेमो नाइट और हैक डे, जहाँ {city} के बिल्डर अपने तजुर्बे बाँटते हैं।' },
  },
  'art-culture': {
    title: { en: 'Art and culture', hi: 'कला और संस्कृति' },
    intro: { en: 'Galleries, theatre, museums and heritage walks across {city}.', hi: '{city} की गैलरी, थिएटर, संग्रहालय और हेरिटेज वॉक।' },
  },
  'travel-outdoors': {
    title: { en: 'Outdoors and day trips', hi: 'आउटडोर और छोटी यात्राएँ' },
    intro: { en: 'Treks, lakes, viewpoints and day trips in and around {city}.', hi: '{city} और आसपास के ट्रेक, झीलें, व्यू पॉइंट और एक दिन की सैर।' },
  },
  workshops: {
    title: { en: 'Workshops', hi: 'वर्कशॉप' },
    intro: { en: 'Pottery, cooking, photography and more: learn something new in {city}.', hi: 'पॉटरी, कुकिंग, फ़ोटोग्राफ़ी और बहुत कुछ: {city} में कुछ नया सीखिए।' },
  },
  networking: {
    title: { en: 'Networking meetups', hi: 'नेटवर्किंग मीटअप' },
    intro: { en: 'Meet people inside and outside your field at relaxed mixers in {city}.', hi: '{city} के आरामदेह मिक्सर में अपने काम के और उससे बाहर के लोगों से मिलिए।' },
  },
  'college-events': {
    title: { en: 'College fests and events', hi: 'कॉलेज फ़ेस्ट और इवेंट' },
    intro: { en: 'Fests, competitions and campus nights happening around {city}.', hi: '{city} के आसपास के फ़ेस्ट, प्रतियोगिताएँ और कैंपस नाइट।' },
  },
  'free-activities': {
    title: { en: 'Free things to do', hi: 'मुफ़्त में घूमने-करने की चीज़ें' },
    intro: { en: 'Parks, markets, walks and events in {city} that cost nothing at all.', hi: '{city} के पार्क, बाज़ार, सैर और इवेंट, जिनमें एक रुपया भी नहीं लगता।' },
  },
};

const fill = (text: string, city: string) => text.replaceAll('{city}', city);

export function cityIntro(slug: string, locale: Lang, city: string): string {
  return (
    CITY_INTRO[slug]?.[locale] ??
    fill(locale === 'hi' ? '{city} के इवेंट, घूमने की जगहें और वहाँ जाने वाले लोग, सब एक जगह।' : 'Events, hangouts and the people going to them in {city}.', city)
  );
}

export function categoryTitle(id: string, locale: Lang, fallback: string): string {
  return CATEGORY_COPY[id]?.title[locale] ?? fallback;
}

export function categoryIntro(id: string, locale: Lang, city: string, name: string): string {
  const copy = CATEGORY_COPY[id]?.intro[locale];
  return copy ? fill(copy, city) : fill(locale === 'hi' ? `{city} में ${name} से जुड़े इवेंट और जगहें।` : `${name} events and places in {city}.`, city);
}
