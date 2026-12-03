/**
 * Customers. Every password here is a dummy test value. Tests that sign in and change things (bag,
 * addresses) should make their own customer with POST /__test/customer, so parallel tests never share one.
 */
export type AddressFixture = {
  label: string;
  name: string;
  mobile: string;
  house: string;
  area: string;
  landmark: string;
  city: string;
  /** WooCommerce state code. */
  state: string;
  pin: string;
  isDefault: boolean;
};

export type CustomerFixture = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  mobile: string;
  /** Unconfirmed accounts cannot sign in (prakriti-headless: "Verify your email first"). */
  verified: boolean;
  addresses: AddressFixture[];
  /** Places a paid order for this customer at reset (for "someone else's order" tests). */
  pastOrder?: boolean;
};

export const HOME_ADDRESS: AddressFixture = {
  label: 'Home',
  name: 'Asha Rao',
  mobile: '9876543210',
  house: 'Flat 4B, Neem Apartments',
  area: 'Koregaon Park',
  landmark: 'Near the lake',
  city: 'Pune',
  state: 'MH',
  pin: '411001',
  isDefault: true,
};

export const OFFICE_ADDRESS: AddressFixture = {
  label: 'Office',
  name: 'Asha Rao',
  mobile: '9876543210',
  house: 'Floor 3, Sona Towers',
  area: 'Bandra Kurla Complex',
  landmark: '',
  city: 'Mumbai',
  state: 'MH',
  pin: '400051',
  isDefault: false,
};

export const CUSTOMERS: CustomerFixture[] = [
  {
    email: 'asha@example.test',
    password: 'Himalaya-Trail-42',
    firstName: 'Asha',
    lastName: 'Rao',
    mobile: '9876543210',
    verified: true,
    addresses: [HOME_ADDRESS, OFFICE_ADDRESS],
  },
  {
    email: 'ravi@example.test',
    password: 'Monsoon-Path-17',
    firstName: 'Ravi',
    lastName: 'Iyer',
    mobile: '9811122233',
    verified: false,
    addresses: [],
  },
  {
    email: 'meera@example.test',
    password: 'Saffron-Hill-63',
    firstName: 'Meera',
    lastName: 'Shah',
    mobile: '9822233344',
    verified: true,
    addresses: [
      {
        ...HOME_ADDRESS,
        name: 'Meera Shah',
        mobile: '9822233344',
        house: '12 Lotus Lane',
        area: 'Satellite',
        landmark: '',
        city: 'Ahmedabad',
        state: 'GJ',
        pin: '380015',
      },
    ],
    pastOrder: true,
  },
];
