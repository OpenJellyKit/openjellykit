import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'net-worth-calculator',
  category: 'business',
  title: 'Net Worth Calculator',
  description:
    'Add up what you own and what you owe to find your net worth, with a breakdown of each asset and debt.',
  intro:
    'Enter the current value of your savings, investments, retirement accounts, property, vehicles and anything else you own, and the balances of your mortgages, loans, credit cards and other debts. The calculator gives your net worth, your total assets and liabilities, and your debt-to-asset ratio.\n\nA breakdown lists each item with its share of your assets or debts, and bars drawn to one scale let you see at a glance what makes up each side. The figures are not added to the page address, so they do not end up in your browser history or a copied link.',
  keywords: [
    'personal balance sheet',
    'assets and liabilities',
    'wealth',
    'debt to asset ratio',
    'household finances',
    'financial snapshot',
    'what am i worth',
    'home equity',
  ],
  related: [
    'business/savings-goal-calculator',
    'business/debt-payoff-planner',
    'business/budget-planner',
    'business/retirement-calculator',
    'business/compound-interest-calculator',
    'business/mortgage-calculator',
  ],
  howItWorks: [
    'Net worth is the sum of everything you own minus the sum of everything you owe. Amounts are added as decimals, so cents come out exact.',
    'The debt-to-asset ratio is total liabilities divided by total assets. Below 100% means you own more than you owe.',
    'Each item’s share is its amount divided by the total of its own side, assets or liabilities.',
    'Property equity is the value of your property minus your mortgages, and cash and investments shows the part of your wealth that is easiest to reach.',
  ],
  faq: [
    {
      q: 'Which currency should I use?',
      a: 'Any, as long as every amount is in the same one. The calculator does not convert currencies or add a symbol; it works with the numbers you enter.',
    },
    {
      q: 'What value should I put on my home or car?',
      a: 'What it would sell for today, less any costs of selling if you want a cautious figure. Using the purchase price usually overstates a car and may understate a home.',
    },
    {
      q: 'Is my information saved or sent anywhere?',
      a: 'No. The figures stay in this page while it is open and are not written to the address bar, so reloading the page starts again from the example values.',
    },
    {
      q: 'Is there a limit on the amounts?',
      a: 'Each amount can be up to 10 trillion, which keeps every total exact to the cent. Amounts cannot be negative: enter a debt on the liabilities side instead.',
    },
  ],
});
