import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'saas-metrics-calculator',
  category: 'business',
  title: 'SaaS Metrics Calculator',
  description:
    'Work out MRR, ARR, churn, lifetime value, acquisition cost and LTV:CAC from one month of subscription figures.',
  intro:
    'Enter a month of figures for a subscription business: recurring revenue at the start, what was added by new customers and upgrades, what was lost to downgrades and cancellations, customer counts, gross margin and what you spent on sales and marketing.\n\nThe calculator gives month-end MRR and ARR, net new MRR, customer and revenue churn, net revenue retention, the quick ratio, average revenue per customer, customer lifetime value, acquisition cost, LTV:CAC and the months it takes to earn back that cost. Figures it cannot work out from your numbers, such as lifetime value in a month with no cancellations, are marked as such rather than guessed.',
  keywords: [
    'mrr',
    'arr',
    'churn rate',
    'ltv',
    'cac',
    'ltv to cac ratio',
    'net revenue retention',
    'quick ratio',
    'cac payback',
    'subscription metrics',
    'startup metrics',
  ],
  related: [
    'business/revenue-calculator',
    'business/roi-calculator',
    'business/payback-period-calculator',
    'business/conversion-rate-calculator',
    'business/cash-flow-forecast',
  ],
  howItWorks: [
    'Month-end MRR is the starting MRR plus new and expansion MRR, minus contraction and churned MRR. ARR is that figure times 12.',
    'Customer churn is cancelled customers divided by customers at the start. Gross revenue churn is contraction plus churned MRR over starting MRR; net revenue retention adds expansion back in.',
    'Average revenue per customer is month-end MRR over month-end customers. Lifetime value is that amount times gross margin, divided by monthly customer churn.',
    'Acquisition cost is the month’s sales and marketing spend divided by new customers. CAC payback is that cost over one customer’s monthly gross profit.',
  ],
  faq: [
    {
      q: 'What is a good LTV:CAC ratio?',
      a: 'A ratio of about 3 : 1 is a common rule of thumb. Below 1 : 1, customers bring in less than they cost to win. Far above 5 : 1 can mean you could grow faster by spending more on acquisition.',
    },
    {
      q: 'Why is lifetime value missing?',
      a: 'Lifetime value divides by the churn rate, so a month with no cancellations would give an endless lifetime. Enter the figures of a typical month, or an average over several months, to get a usable estimate.',
    },
    {
      q: 'Should I enter monthly or annual figures?',
      a: 'Monthly. Every revenue figure is recurring revenue per month, and the spend and customer counts are for the same month. For annual plans, enter the monthly equivalent of each plan.',
    },
    {
      q: 'Does gross margin matter?',
      a: 'Yes. Lifetime value and CAC payback use gross profit, not revenue, because the cost of serving a customer comes out of what they pay. Enter 100% to see the revenue-based figures instead.',
    },
    {
      q: 'Are my numbers sent anywhere?',
      a: 'No. Everything is calculated in your browser. The figures are kept in the page address so you can bookmark or share the calculation; leave out anything you would not want in a link.',
    },
  ],
});
