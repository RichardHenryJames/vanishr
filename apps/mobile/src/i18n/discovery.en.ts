/** Strings of the discovery screens (home, explore, search, map, event, place, hangouts). `discovery.hi.ts` must have the same shape. */
export const discoveryEn = {
  common: {
    offlineTitle: "You're offline", offlineBody: 'Reconnect to see the latest.', loadMoreFailed: "Couldn't load more. Tap to try again.",
    end: "You've seen it all", openSettings: 'Settings', filters: 'Filters', filtersCount: 'Filters ({count})',
  },
  city: {
    title: 'Choose your city', change: '{city}. Change city', selected: 'Selected', soonBadge: 'Coming soon',
  },
  home: {
    near: 'Near me', nearOn: 'Near you', today: 'Today', weekend: 'Weekend', hangouts: 'Hangouts', map: 'Map',
    slide: '{title}, {index} of {total}', going: "I'm going", goingDone: 'Going', curatedTitle: 'Curated suggestions',
    friendsToo_one: '{count} friend too', friendsToo_other: '{count} friends too', yourPlan: 'Your plan',
    explore: 'Explore',
  },
  explore: {
    hangoutsTitle: 'Hangouts', hangoutsBody: 'See where people are heading', mapTitle: 'Map', mapBody: "What's on around you",
    clearFilters: 'Clear filters', pickDate: 'Pick a date', free: 'Free', segment: 'Show events or places',
  },
  filters: {
    title: 'Filters', when: 'When', category: 'Category', price: 'Price', freeOnly: 'Free only', priceAny: 'Any price', priceUnder: 'Under {amount}',
    distance: 'Distance', distanceAny: 'Any distance', distanceWithin: '{km} km', distanceNote: 'Uses your location only while you browse.',
    sort: 'Sort by', sortRelevance: 'For you', sortDate: 'Soonest', sortPopular: 'Popular', sortDistance: 'Nearest', reset: 'Clear all',
    apply: 'Show results', needsLocation: 'Turn on location to sort by distance.',
  },
  calendar: { previous: 'Previous month', next: 'Next month', selected: 'selected' },
  search: {
    placeholder: 'Search events, places, people', clear: 'Clear search', searchFor: 'Search for "{query}"', recent: 'Recent searches',
    clearAll: 'Clear all', removeRecent: 'Remove {query}', browse: 'Browse by category',
    tabAll: 'All', tabEvents: 'Events', tabPlaces: 'Places', tabCommunities: 'Communities', tabPeople: 'People', tabOrganizers: 'Organisers',
    noResultsTitle: 'Nothing for "{query}"', noResultsBody: 'Check the spelling or try fewer words.', areas: 'Areas',
    placesCount_one: '{count} place', placesCount_other: '{count} places', errorTitle: "Search didn't work", startTitle: 'Find your next plan',
    startBody: 'Try a café, a comedy night or the name of your neighbourhood.', typeEvent: 'Event', typeVenue: 'Place', typeCommunity: 'Community',
    typeCategory: 'Category', typeLocation: 'Area', typeQuery: 'Recent', verified: 'Verified organiser', organizer: 'Organiser',
    results_one: '{count} result', results_other: '{count} results',
  },
  map: {
    title: 'Map', events: 'Events', places: 'Places', showList: 'Show as list', showMap: 'Show map', searchArea: 'Search this area',
    locate: 'Show my location', zoomIn: 'Zoom in', zoomOut: 'Zoom out', attribution: '© OpenStreetMap contributors · OpenFreeMap',
    attributionHint: 'Show map data credits', truncated: 'Showing the top {count}. Zoom in for more.', emptyTitle: 'Nothing in this area',
    emptyBody: 'Move the map or change the filters.', failedTitle: "The map couldn't load", loading: 'Finding places…',
    foundEvents_one: '{count} event', foundEvents_other: '{count} events', foundPlaces_one: '{count} place', foundPlaces_other: '{count} places',
  },
  event: {
    share: 'Share', saveAction: 'Save', savedAction: 'Saved', interested: 'Interested', going: "I'm going", goingDone: "You're going",
    addCalendar: 'Add to calendar', calendarFailed: "Couldn't open your calendar.",
    priceTitle: 'Price', why: 'Why you see this', goingCount_one: '{count} going', goingCount_other: '{count} going',
    interestedCount_one: '{count} interested', interestedCount_other: '{count} interested', attendees: "Who's going", tabGoing: 'Going',
    tabInterested: 'Interested', noAttendees: 'No one yet. Be the first to say you are going.', privateNote: 'Some people keep their plans private, so they are only counted.',
    seeEveryone: 'See everyone', readMore: 'Read more', readLess: 'Show less', photos: 'Photos', photo: 'Photo {index} of {total}', location: 'Location',
    similar: 'You might also like', listedBy: 'Listed by {name}', checkedOn: 'Checked on {date}', report: 'Report this event',
    cancelledTitle: 'This event was cancelled', completedTitle: 'This event has ended', pendingTitle: 'Waiting for review. Only you and moderators can see it.',
    suggestionNote: 'A curated idea, not a confirmed event. Check the details before you go.', sampleNote: 'Sample event for demonstration. It is not real.',
    planWithFriends: 'Plan this with friends', unlisted: 'Unlisted: only people with the link can see it.',
    invite: 'Invite friends', invited: 'Invites sent', chat: 'Event chat',
  },
  comments: {
    title: 'Comments', count_one: '{count} comment', count_other: '{count} comments', placeholder: 'Ask something or share a tip', send: 'Post comment',
    reply: 'Reply', replyingTo: 'Replying to {name}', cancelReply: 'Cancel reply', delete: 'Delete', deleteTitle: 'Delete this comment?',
    deleteBody: 'This cannot be undone.', empty: 'No comments yet. Start the conversation.', signIn: 'Sign in to comment', loadMore: 'Show more comments',
    report: 'Report', errorTitle: "Couldn't load comments", failed: "Your comment didn't post.",
  },
  share: {
    title: 'Share', link: 'Share link', copy: 'Copy link', story: 'Instagram Story', storyTitle: 'Your story card',
    storyBody: 'In the share menu, choose Instagram, then Stories.', storyShare: 'Share the card', storyFailed: "Couldn't make the card. Try again.",
    storyUnavailable: 'Sharing files is not available on this phone.', storyCta: 'Find it on IRL Around', storyPreparing: 'Making your card…',
  },
  venue: {
    goingWeek_one: '{count} person going this week', goingWeek_other: '{count} people going this week', events: 'Events here', hours: 'Opening hours',
    hoursSource: 'From OpenStreetMap, may be out of date', about: 'About', instagram: 'Instagram', report: 'Report this place',
    sampleNote: 'Sample place for demonstration.', runBy: 'Run by', mapData: 'Place data: {credit}',
  },
  hangouts: {
    title: 'Hangouts', subtitle: 'Places people are heading in {city}', allTypes: 'All places', sortLabel: 'Sort places', sortPopular: 'Popular',
    sortNearest: 'Nearest', sortGoing: 'Most going', date: 'Going on', pickDate: 'Pick a date', search: 'Search places', emptyTitle: 'No places match',
    emptyBody: 'Try another type or clear your search.', nobodyTitle: 'Nobody yet on this day', nobodyBody: 'Be the first: open a place and say you are going.',
    showPopular: 'Show popular places', quickGoing: "I'm going", errorTitle: "Couldn't load places", youreGoingOn: "You're going · {day}",
  },
  collection: {
    label: 'Curated collection', picks_one: '{count} pick', picks_other: '{count} picks', emptyTitle: 'Nothing here right now',
    emptyBody: 'This list is being refreshed. Have a look around in Explore.', notFoundTitle: "This collection isn't available",
    notFoundBody: 'It may have been taken down. There is plenty more to see.', errorTitle: "Couldn't load this collection", share: '{title} on IRL Around',
  },
};
