// Central site data: contact details and organisation facts.
// (Navigation lives in data/nav.ts.)

export const site = {
  name: 'Safe Harbours',
  legalName: 'Safe Harbours Family Treatment Homes',
  tagline: 'Ontario Foster Care',
  url: 'https://www.safeharbours.ca',
  phone: '905-294-2137',
  phoneHref: 'tel:+19052942137',
  email: 'info@safeharbours.ca',
  emailHref: 'mailto:info@safeharbours.ca',
  recruitmentEmail: 'recruitment@safeharbours.ca',
  address: {
    street: '517 Upper Sherman Ave.',
    city: 'Hamilton',
    region: 'Ontario',
    postal: 'L8V 3L7',
  },
  social: {
    facebook: 'https://www.facebook.com/profile.php?id=100081716174450',
    instagram: 'https://www.instagram.com/safeharbours/', // the live site's link (2026-12-08)
    linkedin: 'https://www.linkedin.com/company/safe-harbours-family-treatment-homes/',
  },
  // Sister agency (shares the Hamilton office).
  sisterAgency: { name: "Annie's Havens", url: 'https://www.annieshavens.ca' },
} as const;
