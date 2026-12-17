// Site Configuration - Edit this file to update content across the site
import { CAMPAIGN } from './barcode-challenge/campaign.mjs';
export const siteConfig = {
  // Company Info
  companyName: 'Unboxed.Together Ltd',
  siteName: 'Unboxed Together',
  domain: 'unboxedtogether.com',

  // Contact
  email: 'support@unboxedtogether.com',
  mediaEmail: 'support@unboxedtogether.com',

  // Social Links
  social: {
    instagram: 'https://instagram.com/unboxed.together',
    facebook: 'https://facebook.com/unboxed.together',
    tiktok: 'https://www.tiktok.com/@unboxed.together?_r=1&_t=ZN-939W8g6wjGo',
  },

  // Book Info
  bookTitle: 'Unboxed – The Dirty Secret Hiding In Our Diet',
  bookAuthor: 'Lee Jones',
  bookIsbn: '9781068174391',
  bookLinks: {
    // Official IngramSpark direct purchase page (checkout happens on IngramSpark).
    ingramSpark: 'https://shop.ingramspark.com/b/084?params=xDHgHiZVFNQRqZHwQ8ZEXMkfWu3WR8XA30E9lb0WIPF',
    ingramDirect: 'https://igit.me/Unboxed',
    amazonUK: 'https://amzn.eu/d/e4oZvno',
    amazonKindle: 'https://amzn.eu/d/hLbmBWi',
    waterstones: 'https://www.waterstones.com/book/unboxed/lee-j-jones/9781068174391',
    blackwells: 'https://blackwells.co.uk/bookshop/product/Unboxed-by-Lee-J-Jones/9781068174391',
    amazonReview: 'https://www.amazon.co.uk/gp/customer-reviews/R1PTO2E32H47DI?ref_=cm_sw_r_mwn_dprv_ZF0J7NZMJ3V0DBCD186F&language=en-US',
    waterstonesReviews: 'https://www.waterstones.com/book/unboxed/lee-j-jones/9781068174391#reviews',
    // Amazon's review form for the paperback listing (ASIN 1068174390, reached from amazonUK).
    amazonWriteReview: 'https://www.amazon.co.uk/review/create-review?asin=1068174390',
  },

  // Published Brainz Magazine articles
  brainzArticles: [
    {
      title: 'Is Your Food Quietly Stealing Your Energy?',
      excerpt: 'Discover how hidden additives in everyday foods may be affecting your energy levels, focus, and overall wellbeing.',
      link: 'https://www.brainzmagazine.com/post/is-your-food-quietly-stealing-your-energy',
    },
    {
      title: 'Why Businesses Overlook the Biggest Productivity Hack: Food',
      excerpt: 'The link between what we eat and workplace performance is often ignored. Here\'s why it matters.',
      link: 'https://www.brainzmagazine.com/post/why-businesses-overlook-the-biggest-productivity-hack-food',
    },
  ],

  // Brainz Executive Contributor Info
  brainzContributor: {
    name: 'Lee Jones',
    title: 'Executive Contributor',
    award: 'Selected Brainz Top 500 Global Entrepreneurs Awards',
  },

  // Genuine reader reviews supplied by Unboxed Together. Use only the supplied text.
  customerReviews: [
    {
      rating: 5,
      headline: 'Great concept and beautifully presented',
      name: 'Ronny M.',
      verifiedPurchase: true,
      edition: 'Paperback',
      text: "I recently bought Unboxed by Lee Jones at Waterstones and I'm really looking forward to reading it. The concept is intriguing and the book itself is beautifully presented.",
    },
    {
      rating: 5,
      headline: 'Great book and really insightful',
      name: 'Sophie Gladstone',
      edition: 'Paperback',
      date: '2026-06-03',
      text: 'Really enjoyed this book..it was so interesting, full of facts and helpful advice on how adhd is massively affected by our diet.',
    },
  ],

  // SEO
  seo: {
    home: {
      title: 'Unboxed Together | Understand Your Food. Understand Yourself.',
      description: 'Explore ingredients, understand food labels, discover the book Unboxed and connect with a community built around learning, sharing and supporting one another.',
    },
    additives: {
      title: 'Food Database: Search Ingredients and Additives | Unboxed Together',
      description: 'Search ingredients, additives and E numbers in one place and see clear, practical information from the Unboxed Food Database.',
    },
    story: {
      title: 'My Story | Unboxed Together',
      description: 'The journey behind Unboxed Together and why understanding food additives matters.',
    },
    socials: {
      title: 'Follow Us | Unboxed Together',
      description: 'Connect with Unboxed Together on Instagram, Facebook, TikTok, and more.',
    },
    brainz: {
      title: 'Brainz Magazine | Unboxed Together',
      description: 'Brainz Magazine articles and features from Unboxed Together Executive Contributors Lee Jones and Trisha Britton, RN.',
    },
    meetTheTeam: {
      title: 'Meet the Team | Unboxed Together',
      description: 'Meet Lee Jones and Trisha Britton, RN, the founders behind Unboxed Together, and learn how they connect food education with everyday wellbeing.',
    },
    book: {
      title: 'Unboxed: The Dirty Secret Hiding in Our Diet | Lee Jones',
      description: 'Discover Unboxed by Lee Jones, a personal journey exploring modern food, nutrition, ADHD, burnout and wellbeing. Read reviews and find out where to buy.',
    },
    community: {
      title: 'Community | Unboxed Together',
      description: 'A place to learn, connect and support one another. Create your free Unboxed Together member profile.',
    },
    foodNetwork: {
      title: 'Local Food Network: Find Farm Shops and Local Food Suppliers | Unboxed Together',
      description: 'Search approved local farms, farm shops, butchers, bakeries, dairies and growers near you. Find your food, know its source and support your community.',
    },
    barcodeChallenge: {
      title: `The 30-Day Barcode Challenge — Starts ${CAMPAIGN.launchShort} | Unboxed Together`,
      description: `Starts ${CAMPAIGN.launchLabel}. Register free for the 30-day challenge to understand food ingredients, labels, additives and gut health, find local food suppliers and notice how different food choices make you feel.`,
    },
  },

  brandDescription: 'Understand your food. Understand yourself. Find your community.',

  // Legal
  disclaimer: 'Information provided is educational and not medical advice.',
};
