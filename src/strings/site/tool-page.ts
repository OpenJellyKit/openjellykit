import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/tool-page', {
  requiresAModernWeb: 'Requires a modern web browser with JavaScript enabled.',
  breadcrumb: 'Breadcrumb',
  home: 'Home',
  runsOnYourDevice: 'Runs on your device',
  sendsYourRequests: 'Sends the requests you make',
  runsCodeIsolated: 'Runs your code in an isolated frame',
  keepsYourWork: 'Keeps your work in this browser',
  worksInTheBackground: 'Works in the background',
  loadsAnEngineOnFirst: 'Loads an engine on first use',
  aboutTool: (title: string) => `About ${title}`,
  howItWorks: 'How it works',
  questions: 'Questions',
  everythingYouEnterHere:
    'Everything you enter here is processed in this browser tab. Nothing is uploaded, logged or shared.',
  privacyNetwork:
    'This tool sends the requests you make to the address you enter, straight from this browser. Nothing else you enter here is uploaded, logged or shared.',
  privacyPersists:
    'What you make here is kept in this browser until you remove it; Settings can erase it.',
  howPrivacyWorksHere: 'How privacy works here',
  relatedTools: 'Related tools',
  allInCategory: (category: string) => `All ${category.toLowerCase()} tools`,
});
