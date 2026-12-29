import type { discoveryEn } from './discovery.en';

export const discoveryHi: typeof discoveryEn = {
  common: {
    offlineTitle: 'आप ऑफ़लाइन हैं', offlineBody: 'ताज़ा जानकारी के लिए इंटरनेट से जुड़ें।', loadMoreFailed: 'और लोड नहीं हो पाया। दोबारा कोशिश के लिए टैप करें।',
    end: 'बस, इतना ही था', openSettings: 'सेटिंग', filters: 'फ़िल्टर', filtersCount: 'फ़िल्टर ({count})', price: 'कीमत', showMore: 'और देखें',
  },
  city: {
    title: 'अपना शहर चुनिए', change: '{city}. शहर बदलें', selected: 'चुना हुआ', soonBadge: 'जल्द आ रहा है',
  },
  home: {
    near: 'मेरे आस-पास', nearOn: 'आपके पास', nearStop: 'लोकेशन इस्तेमाल करना बंद करें', today: 'आज', weekend: 'वीकेंड', hangouts: 'अड्डे', map: 'नक्शा',
    slide: '{title}, {total} में से {index}', going: 'मैं जा रहा/रही हूँ', goingDone: 'जा रहे हैं', save: 'सेव करें', curatedTitle: 'चुनिंदा सुझाव',
    friendsToo_one: '{count} दोस्त भी', friendsToo_other: '{count} दोस्त भी', planTogether: 'साथ में प्लान बनाएँ', yourPlan: 'आपका प्लान',
    explore: 'और खोजें', sponsored: 'प्रायोजित',
  },
  explore: {
    hangoutsTitle: 'अड्डे', hangoutsBody: 'देखिए लोग कहाँ जा रहे हैं', mapTitle: 'नक्शा', mapBody: 'आपके आस-पास क्या चल रहा है',
    clearFilters: 'फ़िल्टर हटाएँ', pickDate: 'तारीख़ चुनें', free: 'मुफ़्त', categories: 'श्रेणियाँ', segment: 'इवेंट या जगहें दिखाएँ',
  },
  filters: {
    title: 'फ़िल्टर', when: 'कब', category: 'श्रेणी', price: 'कीमत', freeOnly: 'सिर्फ़ मुफ़्त', priceAny: 'कोई भी कीमत', priceUnder: '{amount} तक',
    distance: 'दूरी', distanceAny: 'कितनी भी दूर', distanceWithin: '{km} किमी', distanceNote: 'आपकी लोकेशन सिर्फ़ देखते समय इस्तेमाल होती है।',
    sort: 'किस क्रम में', sortRelevance: 'आपके लिए', sortDate: 'सबसे पहले वाले', sortPopular: 'मशहूर', sortDistance: 'सबसे पास', reset: 'सब हटाएँ',
    apply: 'नतीजे दिखाएँ', needsLocation: 'दूरी से क्रम लगाने के लिए लोकेशन चालू करें।',
  },
  calendar: { previous: 'पिछला महीना', next: 'अगला महीना', selected: 'चुनी हुई' },
  search: {
    placeholder: 'इवेंट, जगहें, लोग खोजें', clear: 'खोज मिटाएँ', searchFor: '"{query}" खोजें', recent: 'हाल की खोजें',
    clearAll: 'सब मिटाएँ', removeRecent: '{query} हटाएँ', browse: 'श्रेणी से देखें', communities: '{city} की कम्युनिटी',
    tabAll: 'सब', tabEvents: 'इवेंट', tabPlaces: 'जगहें', tabCommunities: 'कम्युनिटी', tabPeople: 'लोग', tabOrganizers: 'आयोजक',
    noResultsTitle: '"{query}" से कुछ नहीं मिला', noResultsBody: 'वर्तनी जाँचें या कम शब्द लिखकर देखें।', seeAllType: 'सब देखें', areas: 'इलाक़े',
    placesCount_one: '{count} जगह', placesCount_other: '{count} जगहें', errorTitle: 'खोज पूरी नहीं हो पाई', startTitle: 'अगला प्लान यहीं से',
    startBody: 'किसी कैफ़े, कॉमेडी नाइट या अपने मोहल्ले का नाम लिखकर देखिए।', typeEvent: 'इवेंट', typeVenue: 'जगह', typeCommunity: 'कम्युनिटी',
    typeCategory: 'श्रेणी', typeLocation: 'इलाक़ा', typeQuery: 'हाल की खोज', verified: 'वेरिफ़ाइड आयोजक', organizer: 'आयोजक',
    results_one: '{count} नतीजा', results_other: '{count} नतीजे',
  },
  map: {
    title: 'नक्शा', events: 'इवेंट', places: 'जगहें', showList: 'सूची में देखें', showMap: 'नक्शा देखें', searchArea: 'इस इलाक़े में खोजें',
    locate: 'मेरी जगह दिखाएँ', zoomIn: 'ज़ूम इन', zoomOut: 'ज़ूम आउट', attribution: '© OpenStreetMap योगदानकर्ता · OpenFreeMap',
    attributionHint: 'नक्शे के डेटा का श्रेय देखें', truncated: 'सबसे ख़ास {count} दिख रहे हैं। और देखने के लिए ज़ूम करें।',
    emptyTitle: 'इस इलाक़े में कुछ नहीं', emptyBody: 'नक्शा खिसकाएँ या फ़िल्टर बदलें।', failedTitle: 'नक्शा लोड नहीं हो पाया', loading: 'जगहें ढूँढ रहे हैं…',
    foundEvents_one: '{count} इवेंट', foundEvents_other: '{count} इवेंट', foundPlaces_one: '{count} जगह', foundPlaces_other: '{count} जगहें',
  },
  event: {
    share: 'शेयर करें', saveAction: 'सेव करें', savedAction: 'सेव किया', interested: 'दिलचस्पी है', going: 'मैं जा रहा/रही हूँ', goingDone: 'आप जा रहे हैं',
    tickets: 'टिकट', addCalendar: 'कैलेंडर में जोड़ें', calendarOpened: 'सेव करने के लिए कैलेंडर देखें।', calendarFailed: 'कैलेंडर नहीं खुल पाया।',
    priceTitle: 'कीमत', why: 'आपको यह क्यों दिख रहा है', friendsTitle: 'जो दोस्त जा रहे हैं', goingCount_one: '{count} जा रहा है', goingCount_other: '{count} जा रहे हैं',
    interestedCount_one: '{count} को दिलचस्पी', interestedCount_other: '{count} को दिलचस्पी', attendees: 'कौन-कौन जा रहा है', tabGoing: 'जा रहे हैं',
    tabInterested: 'दिलचस्पी वाले', noAttendees: 'अभी कोई नहीं। सबसे पहले आप बताइए कि आप जा रहे हैं।', privateNote: 'कुछ लोग अपने प्लान निजी रखते हैं, वे सिर्फ़ गिनती में हैं।',
    seeEveryone: 'सब देखें', readMore: 'पूरा पढ़ें', readLess: 'कम दिखाएँ', photos: 'तस्वीरें', photo: '{total} में से तस्वीर {index}', location: 'पता',
    similar: 'आपको ये भी पसंद आ सकते हैं', listedBy: '{name} की लिस्टिंग', checkedOn: '{date} को जाँचा गया', report: 'इस इवेंट की शिकायत करें',
    cancelledTitle: 'यह इवेंट रद्द हो गया है', completedTitle: 'यह इवेंट हो चुका है', pendingTitle: 'जाँच बाक़ी है। अभी सिर्फ़ आप और मॉडरेटर इसे देख सकते हैं।',
    suggestionNote: 'यह एक सुझाव है, पक्का इवेंट नहीं। जाने से पहले जानकारी जाँच लें।', sampleNote: 'यह सिर्फ़ नमूना इवेंट है, असली नहीं।',
    planWithFriends: 'दोस्तों के साथ प्लान बनाएँ', unlisted: 'निजी लिंक: जिसके पास लिंक है वही देख सकता है।', placeLink: 'जगह देखें',
    scrollTop: 'ऊपर जाएँ',
  },
  comments: {
    title: 'बातचीत', count_one: '{count} कमेंट', count_other: '{count} कमेंट', placeholder: 'कुछ पूछें या टिप दें', send: 'कमेंट भेजें',
    reply: 'जवाब दें', replyingTo: '{name} को जवाब', cancelReply: 'जवाब रद्द करें', delete: 'मिटाएँ', deleteTitle: 'यह कमेंट मिटाएँ?',
    deleteBody: 'इसे वापस नहीं लाया जा सकेगा।', empty: 'अभी कोई कमेंट नहीं। बात शुरू कीजिए।', signIn: 'कमेंट करने के लिए साइन इन करें', loadMore: 'और कमेंट देखें',
    report: 'शिकायत करें', errorTitle: 'कमेंट लोड नहीं हो पाए', failed: 'आपका कमेंट पोस्ट नहीं हुआ।',
  },
  share: {
    title: 'शेयर करें', link: 'लिंक भेजें', copy: 'लिंक कॉपी करें', story: 'Instagram स्टोरी', storyTitle: 'आपका स्टोरी कार्ड',
    storyBody: 'शेयर मेन्यू में Instagram चुनें, फिर Stories।', storyShare: 'कार्ड शेयर करें', storyFailed: 'कार्ड नहीं बन पाया। फिर कोशिश करें।',
    storyUnavailable: 'इस फ़ोन पर फ़ाइल शेयर नहीं हो सकती।', storyCta: 'IRL Around पर देखिए', storyPreparing: 'आपका कार्ड बन रहा है…',
  },
  report: {
    title: 'शिकायत करें', body: 'बताइए क्या गड़बड़ है। शिकायत निजी रहती है।', details: 'और बताना चाहें तो (ज़रूरी नहीं)', submit: 'शिकायत भेजें',
    sent: 'शुक्रिया, हम इसे देखेंगे।', already: 'आप इसकी शिकायत पहले ही कर चुके हैं।', failed: 'शिकायत नहीं भेज पाए। फिर कोशिश करें।',
    spam: 'स्पैम', misleading: 'ग़लत या भ्रामक जानकारी', scam: 'धोखाधड़ी', hate: 'नफ़रत फैलाने वाली बात', harassment: 'परेशान करना या धमकाना', sexual: 'अश्लील सामग्री',
    violence: 'हिंसा या ख़तरा', illegal: 'ग़ैरक़ानूनी बात', duplicate: 'एक ही चीज़ दो बार', underage: '18 से कम उम्र का कोई', other: 'कुछ और',
  },
  venue: {
    goingWeek_one: 'इस हफ़्ते {count} व्यक्ति जा रहा है', goingWeek_other: 'इस हफ़्ते {count} लोग जा रहे हैं', events: 'यहाँ होने वाले इवेंट', hours: 'खुलने का समय',
    hoursSource: 'OpenStreetMap से, हो सकता है पुराना हो', about: 'इस जगह के बारे में', instagram: 'Instagram', report: 'इस जगह की शिकायत करें',
    sampleNote: 'यह सिर्फ़ नमूना जगह है।', runBy: 'इन्हें संभालते हैं', mapData: 'जगह की जानकारी: {credit}',
  },
  hangouts: {
    title: 'अड्डे', subtitle: '{city} में लोग कहाँ जा रहे हैं', allTypes: 'सारी जगहें', sortLabel: 'जगहों का क्रम', sortPopular: 'मशहूर',
    sortNearest: 'सबसे पास', sortGoing: 'सबसे ज़्यादा लोग', date: 'किस दिन', pickDate: 'तारीख़ चुनें', search: 'जगह खोजें', emptyTitle: 'कोई जगह नहीं मिली',
    emptyBody: 'कोई और तरह की जगह चुनें या खोज मिटाएँ।', nobodyTitle: 'इस दिन अभी कोई नहीं जा रहा', nobodyBody: 'पहले आप बनिए: कोई जगह खोलें और बताएँ कि आप जा रहे हैं।',
    showPopular: 'मशहूर जगहें दिखाएँ', quickGoing: 'मैं जा रहा/रही हूँ', errorTitle: 'जगहें लोड नहीं हो पाईं',
  },
};
