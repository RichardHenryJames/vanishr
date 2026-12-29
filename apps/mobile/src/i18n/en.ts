import { discoveryEn } from './discovery.en';
import { socialEn } from './social.en';

/**
 * English UI strings. Hindi lives in hi.ts and must have exactly the same keys (a unit test enforces it).
 * Placeholders use {name}. Plural keys come as `<key>_one` / `<key>_other` and are read with tp().
 */
export const en = {
  discovery: discoveryEn,
  social: socialEn,
  common: {
    ok: 'OK', cancel: 'Cancel', retry: 'Try again', done: 'Done', close: 'Close', save: 'Save', saved: 'Saved', next: 'Next', back: 'Back',
    skip: 'Skip', continue: 'Continue', loading: 'Loading', seeAll: 'See all', free: 'Free', search: 'Search', clear: 'Clear', share: 'Share',
    remove: 'Remove', edit: 'Edit', delete: 'Delete', signIn: 'Sign in', signOut: 'Sign out', open: 'Open', today: 'Today', tomorrow: 'Tomorrow',
    weekend: 'This weekend', thisWeek: 'This week', anytime: 'Any time', all: 'All', you: 'You', change: 'Change', copy: 'Copy', copied: 'Copied',
    on: 'On', off: 'Off', sample: 'Sample', suggestion: 'Curated suggestion', adLabel: 'Ad', attribution: 'Photo: {credit}',
  },
  tabs: { home: 'Home', explore: 'Explore', create: 'Create', activity: 'Activity', profile: 'Profile' },
  home: {
    greetingMorning: 'Good morning', greetingAfternoon: 'Good afternoon', greetingEvening: 'Good evening', greetingNight: 'Late night?',
    greetingName: '{greeting}, {name}', searchPlaceholder: 'Search events, places, people', changeCity: 'Change city',
    curatedBanner: 'Curated suggestions for {city}. Real dates will appear as organizers add them.',
    emptyTitle: 'Nothing here yet', emptyBody: 'New things are added to {city} every day. Pull down to refresh.',
    errorTitle: "We couldn't load your feed", errorBody: 'Check your connection and try again.',
    nearMe: 'Near me', nearMeOn: 'Showing places near you', nearMeDenied: 'Location is off. You can turn it on in your phone settings.',
    sampleNote: 'Sample content is labelled so you always know what is real.', featured: 'Featured events', openSearch: 'Search',
  },
  explore: {
    title: 'Explore', searchPlaceholder: 'Search in {city}', allCategories: 'All', emptyTitle: 'No events match',
    emptyBody: 'Try another day or category. New events are added all the time.', errorTitle: "Couldn't load events", places: 'Places', events: 'Events',
    placesEmptyTitle: 'No places yet', placesEmptyBody: 'Places people love are added city by city. Check back soon.',
  },
  create: {
    sheetTitle: 'Create', event: 'Event', eventSub: 'List something that is happening', plan: 'Plan', planSub: 'Plan something with friends and let them vote',
    community: 'Community', communitySub: 'Bring people with a shared interest together', going: "I'm going", goingSub: 'Tell your people where you will be',
    comingTitle: '{what} is on its way', comingBody: 'This part of IRL Around arrives in an update. Updates reach you automatically, so there is nothing to install.',
    open: 'Open create menu', closeMenu: 'Close create menu',
  },
  activity: {
    title: 'Activity', emptyTitle: "You're all caught up", emptyBody: 'Invites, plan updates and event reminders will show up here.',
    signInTitle: "See what's happening with your people", signInBody: 'Sign in to get invites, plan updates and reminders.', errorTitle: "Couldn't load activity",
    markAllRead: 'Mark all read',
  },
  profile: {
    title: 'Profile', signInTitle: 'Your IRL Around profile', signInBody: 'Sign in to save events, follow people and make plans.', settings: 'Settings',
    followers: 'Followers', following: 'Following', editProfile: 'Edit profile', saved: 'Saved', goingTo: 'Going', plans: 'Plans', communities: 'Communities',
    comingSection: 'Arrives in an update', errorTitle: "Couldn't load your profile",
  },
  auth: {
    title: 'Welcome to IRL Around', subtitle: 'Find your people. Discover your city. Make real plans.', email: 'Email', emailPlaceholder: 'you@example.com',
    emailInvalid: 'Enter a valid email address', continueEmail: 'Continue with email', or: 'or', google: 'Continue with Google', apple: 'Continue with Apple',
    codeTitle: 'Check your email', codeBody: 'We sent a 6-digit code to {email}.', codeLabel: '6-digit code', codeInvalid: 'Enter all 6 digits',
    resendIn: 'Resend code in {seconds}s', resend: 'Resend code', resent: 'New code sent', changeEmail: 'Use a different email',
    adult: "I'm 18 or older", adultRequired: 'You need to be 18 or older to use IRL Around.', terms: 'By continuing you agree to the Terms and the Privacy Policy.',
    termsLink: 'Terms', privacyLink: 'Privacy Policy', referral: 'Have a referral code?', referralPlaceholder: 'Referral code (optional)',
    wrongCode: "That code didn't work. Check it and try again.", tooMany: 'Too many tries. Wait a moment and try again.', generic: "We couldn't sign you in. Try again.",
    signedOutNotice: 'You were signed out. Sign in again to continue.', promptTitle: 'Sign in to continue', verify: 'Verify and continue',
    reasonSave: 'Sign in to save this.', reasonGoing: "Sign in to say you're going.", reasonCreate: 'Sign in to create.', reasonFollow: 'Sign in to follow people.',
    reasonGeneric: 'Sign in to keep going.', googleFailed: "Google sign-in didn't finish. Try again or use your email.", welcomeBack: 'Welcome back',
  },
  onboarding: {
    welcomeTitle: 'A fresh start', welcomeBody: 'Your old chats stay on your old app version. IRL Around is a new app built around real-life plans.',
    welcomeCta: "Let's go", ageTitle: 'Before we start', ageBody: 'IRL Around is for people who are 18 or older. Please confirm your age.',
    ageConfirm: "I'm 18 or older", ageDecline: "I'm younger", ageBlocked: 'IRL Around is only for people 18 and older. Come back when you are.',
    cityTitle: 'Where are you?', cityBody: 'Pick your city to see what is on. You can change it any time.', comingSoon: 'Coming soon',
    waitlistTitle: '{city} is coming soon', waitlistBody: "Leave your email and we'll tell you the day it opens.", waitlistCta: 'Notify me',
    waitlistDone: "You're on the list.", waitlistEmail: 'Your email', interestsTitle: 'What are you into?',
    interestsBody: 'Pick at least {min}. This helps us show you the right things.', interestsCount_one: '{count} picked', interestsCount_other: '{count} picked',
    start: 'Start exploring', step: 'Step {current} of {total}', cityError: "We couldn't load the cities.",
  },
  settings: {
    title: 'Settings', language: 'Language', theme: 'Appearance', themeSystem: 'System', themeLight: 'Light', themeDark: 'Dark', city: 'City',
    account: 'Account', preferences: 'Preferences', notifications: 'Notifications', notificationsBody: 'Choose what we are allowed to notify you about.',
    pushOff: 'Notifications are off for IRL Around. Turn them on in your phone settings to receive these.', turnOnPush: 'Turn on notifications',
    notif_follows: 'New followers', notif_invites: 'Invitations', notif_plans: 'Plan updates', notif_reminders: 'Event reminders', notif_community: 'Communities',
    notif_organizer: 'Organizer announcements', notif_messages: 'Messages', notif_going: 'Friends going out', notif_email: 'Email updates',
    goingVisibility: "Who can see where I'm going", goingVisibilityBody: 'This is the default when you say you are going to a place.',
    haptics: 'Haptic feedback', hapticsBody: 'Small vibrations when you tap, save and confirm.', analytics: 'Share anonymous usage',
    analyticsBody: 'Helps us fix and improve the app. Never includes your name, email or location.', analyticsReset: 'Reset my anonymous ID',
    analyticsResetDone: 'Anonymous ID reset', privacy: 'Privacy policy', terms: 'Terms of use', about: 'About and updates', adChoices: 'Ad choices',
    adChoicesBody: 'Review or change your ad consent.', exportData: 'Export my data', exportBody: 'Get a copy of everything we store about you.',
    exportFailed: "Couldn't prepare your export. Try again.", deleteAccount: 'Delete account',
    deleteBody: 'This permanently deletes your account and your personal data. It cannot be undone. Type DELETE to confirm.',
    deleteConfirmHint: 'Type DELETE', deleteConfirm: 'Delete my account', deleteDone: 'Your account was deleted.', signOutTitle: 'Sign out?',
    signOutBody: 'You can sign back in any time with your email.', version: 'Version {version}', signedInAs: 'Signed in as {name}', signedOutBody: 'Sign in to sync your choices.',
    linkMissing: 'This link is not set up in this build yet.',
  },
  visibility: {
    followers: 'Followers', followersBody: 'Only people who follow you can see it.', public: 'Public', publicBody: 'Anyone on IRL Around can see it.',
    private: 'Only me', privateBody: 'Counted in the total, but nobody sees your name.', sheetTitle: 'Who can see this?',
  },
  about: {
    title: 'About and updates', version: 'App version', build: 'Build number', updateId: 'Update ID', channel: 'Channel', runtime: 'Runtime',
    running: 'Running', embedded: 'Built-in version', ota: 'Downloaded update', lastCheck: 'Last check', never: 'Not yet this session', check: 'Check for updates',
    checking: 'Checking…', upToDate: "You're on the latest version", downloading: 'Downloading an update…', ready: 'Update ready. Restart to use it.',
    error: "Couldn't check for updates. Try again later.", bundleNote: 'Bundle note', disabled: 'Updates are off in development builds', restart: 'Restart now',
    recovered: 'The app recovered from a faulty update and is running the built-in version.', created: 'Update created', none: 'None', debugSection: 'Developer',
    openDesign: 'Open design kit', openNative: 'Open native check',
  },
  updates: {
    bannerTitle: 'Update ready', bannerBody: 'Restart to get the latest version.', bannerCta: 'Restart',
    forceTitle: 'Update required', forceBody: 'This version of IRL Around is too old to keep working. Update it from the store to continue.', forceCta: 'Open the store',
    forceInstalled: 'Installed {installed}, required {required}',
  },
  offline: { banner: "You're offline. Showing what we already have.", back: 'Back online' },
  errors: {
    generic: 'Something went wrong', network: 'Check your connection and try again.', notFound: "We couldn't find that.", rateLimited: 'Slow down a little and try again in a moment.',
    boundaryTitle: 'Something broke on our side', boundaryBody: 'Sorry about that. Restarting usually fixes it.', boundaryRestart: 'Restart the app',
    boundaryRecover: 'Check for a fix', saveFailed: "Couldn't save that. Try again.", tryAgain: 'Try again',
  },
  going: {
    title: "Who's going", imGoing: "I'm going", youreGoing: "You're going", cancelGoing: 'Not going anymore', makePlan: 'Make it a plan',
    makePlanBody: 'Invite people and let them vote on the details.', nobody: 'Nobody yet. Be the first.', friendsGoing_one: '{count} friend going',
    friendsGoing_other: '{count} friends going', count_one: '{count} going', count_other: '{count} going', visibilityLabel: 'Visible to {who}',
    youAndFriends: 'You and {count} more', onDate: 'Going on {date}', pickDate: 'Pick a day', seeWho: 'See who is going', done: 'Confirmed',
    privateNote: 'Only you can see your name here.', signInPrompt: 'Sign in to say where you will be and see who else is going.',
  },
  cards: {
    going: '{count} going', interested: '{count} interested', friendsGoing: '{names} going', freeEntry: 'Free', typeAndDistance: '{type} · {distance}', goingThisWeek: '{count} going this week',
    members_one: '{count} member', members_other: '{count} members',
  },
  plans: {
    status_voting: 'Voting', status_finalized: 'Finalised', status_cancelled: 'Cancelled', status_completed: 'Done', hostedBy: 'Hosted by {name}',
    invited: "You're invited", join: 'Join this plan', joined: "You're in", full: 'This plan is full', options: 'Options',
  },
  entity: {
    when: 'When', where: 'Where', about: 'About', organizer: 'Organised by', upcoming: 'Coming up', members: 'Members', tickets: 'Get tickets', website: 'Website',
    directions: 'Directions', join: 'Join', joined: 'Joined', requested: 'Request sent', follow: 'Follow', followingAction: 'Following', requestedFollow: 'Requested',
    notFoundTitle: "We couldn't find that", notFoundBody: 'It may have been removed, or the link is old.', goHome: 'Go to Home', errorTitle: "Couldn't load this page",
    interestedCount: '{count} interested', savedCount: '{count} saved', verified: 'Verified', restricted: 'This profile is private.', hours: 'Opening hours',
    noUpcoming: 'Nothing scheduled yet. Check back soon.', previewNote: 'The full page arrives in an update. No install needed.', book: 'Book or get details',
  },
  ads: { why: 'Ads help keep IRL Around free.', label: 'Ad' },
  push: { title: 'Stay in the loop', body: 'Turn on notifications to hear about invites, plan updates and event reminders.', enable: 'Turn on', notNow: 'Not now' },
  location: { prompt: 'Allow location to see what is near you', denied: 'Location is off for IRL Around.', unavailable: "Couldn't find your position right now." },
  design: { title: 'Design kit', subtitle: 'Every building block in light and dark, with sample data.', light: 'Light', dark: 'Dark', toggle: 'Dark mode' },
  share: { event: '{title} on IRL Around', place: '{title} on IRL Around', plan: 'Join my plan on IRL Around: {title}' },
  toast: { retry: 'Retry', copied: 'Copied to clipboard', saved: 'Saved', removedSaved: 'Removed from saved' },
};

export type Catalog = typeof en;
