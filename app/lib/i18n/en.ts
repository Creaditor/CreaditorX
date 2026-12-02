/**
 * English texts. This file defines the keys; every other language must provide
 * the same keys (TypeScript checks it). Use {name} for values filled in at runtime.
 */
export const en = {
  'app.name': 'CreaditorX',
  'app.description': 'Describe your idea in your own words and get a working website or app.',

  'auth.connecting.title': 'Connecting to your account…',
  'auth.connecting.body': 'This only takes a moment.',
  'auth.standalone.title': 'Open this from your account',
  'auth.standalone.body':
    'To start building, open CreaditorX from inside your account (for example, from your SendMsg dashboard).',
  'auth.error.title': "We couldn't sign you in",
  'auth.error.retry': 'Try again',
  'auth.error.timeout': 'We could not connect to your account. Please reload the page.',
  'auth.error.notAllowed': 'This site is not allowed to open CreaditorX.',
  'auth.error.partner': 'Your account could not sign you in right now. Please reload the page.',

  'header.home': 'CreaditorX, start a new project',
  'header.projects': 'My projects',
  'header.panels': 'Panels',
  'header.chat': 'Chat',
  'header.app': 'Your app',
  'header.cannotHideChat': 'Open your app first to hide the chat',

  'home.title': 'What would you like to build?',
  'home.subtitle': "Describe your idea in your own words. We'll build it and show it to you right away.",
  'home.ideasHeading': 'Need an idea? Start from one of these',

  'idea.business.title': 'Business website',
  'idea.business.prompt':
    'A one-page website for my small business with a welcome section, a list of services with prices, customer reviews, and a contact form.',
  'idea.booking.title': 'Booking page',
  'idea.booking.prompt':
    'A booking page where customers choose a service, pick a date and time, and leave their name and phone number.',
  'idea.menu.title': 'Restaurant menu',
  'idea.menu.prompt':
    'An online menu for my restaurant with categories, dishes with photos and prices, and a button to call or order on WhatsApp.',
  'idea.event.title': 'Event sign-up',
  'idea.event.prompt':
    'A sign-up page for an event with the date, location, a short agenda, and a registration form that shows a thank-you message.',
  'idea.shop.title': 'Small online shop',
  'idea.shop.prompt':
    'A simple online shop with product cards, a shopping cart, and an order form with delivery details.',
  'idea.calculator.title': 'Price calculator',
  'idea.calculator.prompt':
    'A price calculator where customers choose options and see the total price update right away, with a button to request a quote.',

  'prompt.labelStart': 'Describe your idea',
  'prompt.labelChat': 'Ask for a change',
  'prompt.placeholderStart': 'For example: a website for my hair salon with prices, photos, and a booking form',
  'prompt.placeholderChat': 'Tell us what to change, for example: make the buttons green and add our phone number',
  'prompt.improve': 'Improve my description',
  'prompt.improving': 'Improving…',
  'prompt.improved': 'Description improved',
  'prompt.improveHint': "Rewrite your description so it's clearer and more detailed",
  'prompt.build': 'Build it',
  'prompt.send': 'Send',
  'prompt.stop': 'Stop',

  'chat.error': 'Something went wrong. Please try again.',
  'chat.historyUnavailable': "We couldn't save your project. Your latest changes may be lost if you leave this page.",
  'chat.loadFailed': "We couldn't open this project. Please try again.",

  'menu.newProject': 'New project',
  'menu.title': 'My projects',
  'menu.close': 'Close',
  'menu.empty': "You don't have any projects yet.",
  'menu.deleteTitle': 'Delete this project?',
  'menu.deleteBody': 'You are about to delete {name}. This cannot be undone.',
  'menu.deleteLabel': 'Delete project',
  'menu.cancel': 'Cancel',
  'menu.delete': 'Delete',
  'menu.deleteFailed': "We couldn't delete the project.",
  'menu.loadFailed': "We couldn't load your projects. Please try again.",
  'date.today': 'Today',
  'date.yesterday': 'Yesterday',
  'date.last30Days': 'Last 30 days',

  'workbench.preview': 'Preview',
  'workbench.code': 'Code',
  'workbench.terminal': 'Terminal',
  'workbench.close': 'Close',
  'workbench.saveFailed': "We couldn't save the file.",

  'preview.reload': 'Reload',
  'preview.desktop': 'Computer view',
  'preview.mobile': 'Phone view',
  'preview.openNewTab': 'Open in a new tab',
  'preview.emptyTitle': 'Your app will appear here',
  'preview.emptyBody': 'Describe what you want in the chat and we will start building it.',
  'preview.starting': 'Getting your app ready…',
  'preview.connecting': 'Opening your workspace…',
  'preview.reconnecting': 'Reconnecting…',
  'preview.asleepTitle': 'Your project took a nap',
  'preview.asleepBody': 'Nothing happened here for a while. Wake it up to continue.',
  'preview.asleepAction': 'Wake it up',
  'preview.busyTitle': 'All workspaces are taken',
  'preview.busyBody': 'Many people are building right now. Please try again in a minute.',
  'preview.failedTitle': "We couldn't open your workspace",
  'preview.failedBody': 'Please check your internet connection and try again.',
  'preview.retry': 'Try again',

  'artifact.building': 'Building your app',
  'artifact.ready': 'Your app is ready',
  'artifact.failed': 'Something went wrong while building',
  'artifact.progress': 'Step {done} of {total}',
  'artifact.view': 'View your app',
  'artifact.showDetails': 'Show technical details',
  'artifact.hideDetails': 'Hide technical details',
  'artifact.createFile': 'Create',
  'artifact.runCommand': 'Run command',

  'code.copy': 'Copy code',
  'theme.toggle': 'Switch between light and dark',
  'language.label': 'Language',
};

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
