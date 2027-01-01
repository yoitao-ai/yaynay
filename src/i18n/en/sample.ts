// 「看示例」用的数据，全部是编的。
export default {
  planner: 'Planner',
  plannerSpec: 'Plans the week and coordinates the others',
  writer: 'Writer',
  writerSpec: 'Drafts posts and docs',
  support: 'Support',
  supportSpec: 'Answers customers',
  project: 'bakery-shop',
  otherProject: 'recipe-notes',
  q1: {
    title: 'Launch date for the spring menu page',
    question: 'Ship the spring menu page Monday instead of Wednesday?',
    gist: 'Photos are ready. Monday means finishing the copy tonight.',
    yes: 'Ship Monday',
    yesDetail: 'I finish the copy tonight',
    no: 'Keep Wednesday'
  },
  q2: {
    title: 'Reply to a refund request',
    question: 'Refund the duplicate order in full?',
    gist: 'The customer was charged twice for one cake box.',
    yes: 'Refund in full',
    no: 'Offer store credit'
  },
  q3: { title: 'Newsletter subject line', question: 'Which subject line should the newsletter use?', gist: 'Both fit under 40 characters.', yes: 'Spring is on the menu', no: 'New this week' },
  doing: ['Writing the opening-hours FAQ', 'Comparing two delivery providers'],
  waiting: 'Gluten-free label wording',
  waitingFor: 'Waiting for the printer to reply',
  planned: ['Draft the May newsletter', 'Tidy the product photos'],
  finished: ['Fixed the checkout typo', 'Sent the supplier summary'],
  todos: ['Call the flour supplier', 'Check the new price list', 'Book a photographer', 'Renew the domain'],
  tabs: ['Fix the cart total rounding', 'Add allergen filter', 'Summarise customer feedback'],
  says: ['Tests pass. The total now rounds once, at the end.', 'Should I also filter the home page?', 'Grouped 42 comments into 5 themes.'],
  log: ['Rounded cart totals once', 'Drafted the FAQ', 'Comparing delivery providers'],
  logSays: ['Tests pass. The total now rounds once, at the end.', 'The opening-hours FAQ draft is ready to read.', 'One quote is in. Still waiting on the other.'],
  summary: 'The cart rounding bug is fixed and the FAQ draft is ready.\n\nDone\n- bakery-shop fixed the cart total rounding\n- Writer drafted the opening-hours FAQ\n\nStill going\n- Planner is comparing delivery providers\n\nNeeds your call\n- Planner asks whether to ship the spring menu page on Monday',
  noOrca: 'This is a sample. For real questions, it opens the item in Orca.',
  noOpen: 'This is a sample, so there’s nothing to open',
  server: 'Laptop'
}
