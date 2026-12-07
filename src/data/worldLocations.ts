export interface WorldCountryMeta {
  code: string;
  name: string;
  flag: string;
  lat: number;
  lng: number;
  aliases?: string[];
}

export interface WorldCityOption {
  city: string;
  country: string;
  countryCode: string;
  flag: string;
  lat?: number;
  lng?: number;
}

export function countryCodeToFlag(code?: string): string {
  if (!code || !/^[a-zA-Z]{2}$/.test(code.trim())) return '🌍';
  const upper = code.trim().toUpperCase();
  return String.fromCodePoint(...[...upper].map((ch) => 127397 + ch.charCodeAt(0)));
}

const RAW_WORLD_COUNTRIES: Array<[string, string, number, number, string[]?]> = [
  ['AF', 'Afghanistan', 33.9391, 67.71],
  ['AL', 'Albania', 41.1533, 20.1683],
  ['DZ', 'Algeria', 28.0339, 1.6596],
  ['AD', 'Andorra', 42.5063, 1.5218],
  ['AO', 'Angola', -11.2027, 17.8739],
  ['AG', 'Antigua and Barbuda', 17.0608, -61.7964],
  ['AR', 'Argentina', -38.4161, -63.6167],
  ['AM', 'Armenia', 40.0691, 45.0382],
  ['AU', 'Australia', -25.2744, 133.7751],
  ['AT', 'Austria', 47.5162, 14.5501],
  ['AZ', 'Azerbaijan', 40.1431, 47.5769],
  ['BS', 'Bahamas', 25.0343, -77.3963],
  ['BH', 'Bahrain', 26.0667, 50.5577],
  ['BD', 'Bangladesh', 23.685, 90.3563],
  ['BB', 'Barbados', 13.1939, -59.5432],
  ['BY', 'Belarus', 53.7098, 27.9534],
  ['BE', 'Belgium', 50.5039, 4.4699],
  ['BZ', 'Belize', 17.1899, -88.4976],
  ['BJ', 'Benin', 9.3077, 2.3158],
  ['BT', 'Bhutan', 27.5142, 90.4336],
  ['BO', 'Bolivia', -16.2902, -63.5887],
  ['BA', 'Bosnia and Herzegovina', 43.9159, 17.6791],
  ['BW', 'Botswana', -22.3285, 24.6849],
  ['BR', 'Brazil', -14.235, -51.9253],
  ['BN', 'Brunei', 4.5353, 114.7277],
  ['BG', 'Bulgaria', 42.7339, 25.4858],
  ['BF', 'Burkina Faso', 12.2383, -1.5616],
  ['BI', 'Burundi', -3.3731, 29.9189],
  ['CV', 'Cabo Verde', 16.5388, -23.0418],
  ['KH', 'Cambodia', 12.5657, 104.991],
  ['CM', 'Cameroon', 7.3697, 12.3547],
  ['CA', 'Canada', 56.1304, -106.3468],
  ['CF', 'Central African Republic', 6.6111, 20.9394],
  ['TD', 'Chad', 15.4542, 18.7322],
  ['CL', 'Chile', -35.6751, -71.543],
  ['CN', 'China', 35.8617, 104.1954],
  ['CO', 'Colombia', 4.5709, -74.2973],
  ['KM', 'Comoros', -11.6455, 43.3333],
  ['CG', 'Congo', -0.228, 15.8277],
  ['CD', 'Congo (DRC)', -4.0383, 21.7587],
  ['CR', 'Costa Rica', 9.7489, -83.7534],
  ['CI', "Côte d'Ivoire", 7.54, -5.5471, ['Ivory Coast']],
  ['HR', 'Croatia', 45.1, 15.2],
  ['CU', 'Cuba', 21.5218, -77.7812],
  ['CY', 'Cyprus', 35.1264, 33.4299],
  ['CZ', 'Czechia', 49.8175, 15.473, ['Czech Republic']],
  ['DK', 'Denmark', 56.2639, 9.5018],
  ['DJ', 'Djibouti', 11.8251, 42.5903],
  ['DM', 'Dominica', 15.415, -61.371],
  ['DO', 'Dominican Republic', 18.7357, -70.1627],
  ['EC', 'Ecuador', -1.8312, -78.1834],
  ['EG', 'Egypt', 26.8206, 30.8025],
  ['SV', 'El Salvador', 13.7942, -88.8965],
  ['GQ', 'Equatorial Guinea', 1.6508, 10.2679],
  ['ER', 'Eritrea', 15.1794, 39.7823],
  ['EE', 'Estonia', 58.5953, 25.0136],
  ['SZ', 'Eswatini', -26.5225, 31.4659, ['Swaziland']],
  ['ET', 'Ethiopia', 9.145, 40.4897],
  ['FJ', 'Fiji', -17.7134, 178.065],
  ['FI', 'Finland', 61.9241, 25.7482],
  ['FR', 'France', 46.2276, 2.2137],
  ['GA', 'Gabon', -0.8037, 11.6094],
  ['GM', 'Gambia', 13.4432, -15.3101],
  ['GE', 'Georgia', 42.3154, 43.3569],
  ['DE', 'Germany', 51.1657, 10.4515],
  ['GH', 'Ghana', 7.9465, -1.0232],
  ['GR', 'Greece', 39.0742, 21.8243],
  ['GD', 'Grenada', 12.1165, -61.679],
  ['GT', 'Guatemala', 15.7835, -90.2308],
  ['GN', 'Guinea', 9.9456, -9.6966],
  ['GW', 'Guinea-Bissau', 11.8037, -15.1804],
  ['GY', 'Guyana', 4.8604, -58.9302],
  ['HT', 'Haiti', 18.9712, -72.2852],
  ['HN', 'Honduras', 15.2, -86.2419],
  ['HK', 'Hong Kong', 22.3193, 114.1694],
  ['HU', 'Hungary', 47.1625, 19.5033],
  ['IS', 'Iceland', 64.9631, -19.0208],
  ['IN', 'India', 20.5937, 78.9629],
  ['ID', 'Indonesia', -0.7893, 113.9213],
  ['IR', 'Iran', 32.4279, 53.688],
  ['IQ', 'Iraq', 33.2232, 43.6793],
  ['IE', 'Ireland', 53.1424, -7.6921],
  ['IL', 'Israel', 31.0461, 34.8516],
  ['IT', 'Italy', 41.8719, 12.5674],
  ['JM', 'Jamaica', 18.1096, -77.2975],
  ['JP', 'Japan', 36.2048, 138.2529],
  ['JO', 'Jordan', 30.5852, 36.2384],
  ['KZ', 'Kazakhstan', 48.0196, 66.9237],
  ['KE', 'Kenya', -0.0236, 37.9062],
  ['KI', 'Kiribati', -3.3704, -168.734],
  ['KW', 'Kuwait', 29.3117, 47.4818],
  ['KG', 'Kyrgyzstan', 41.2044, 74.7661],
  ['LA', 'Laos', 19.8563, 102.4955],
  ['LV', 'Latvia', 56.8796, 24.6032],
  ['LB', 'Lebanon', 33.8547, 35.8623],
  ['LS', 'Lesotho', -29.61, 28.2336],
  ['LR', 'Liberia', 6.4281, -9.4295],
  ['LY', 'Libya', 26.3351, 17.2283],
  ['LI', 'Liechtenstein', 47.166, 9.5554],
  ['LT', 'Lithuania', 55.1694, 23.8813],
  ['LU', 'Luxembourg', 49.8153, 6.1296],
  ['MO', 'Macao', 22.1987, 113.5439],
  ['MG', 'Madagascar', -18.7669, 46.8691],
  ['MW', 'Malawi', -13.2543, 34.3015],
  ['MY', 'Malaysia', 4.2105, 101.9758],
  ['MV', 'Maldives', 3.2028, 73.2207],
  ['ML', 'Mali', 17.5707, -3.9962],
  ['MT', 'Malta', 35.9375, 14.3754],
  ['MH', 'Marshall Islands', 7.1315, 171.1845],
  ['MR', 'Mauritania', 21.0079, -10.9408],
  ['MU', 'Mauritius', -20.3484, 57.5522],
  ['MX', 'Mexico', 23.6345, -102.5528],
  ['FM', 'Micronesia', 7.4256, 150.5508],
  ['MD', 'Moldova', 47.4116, 28.3699],
  ['MC', 'Monaco', 43.7384, 7.4246],
  ['MN', 'Mongolia', 46.8625, 103.8467],
  ['ME', 'Montenegro', 42.7087, 19.3744],
  ['MA', 'Morocco', 31.7917, -7.0926],
  ['MZ', 'Mozambique', -18.6657, 35.5296],
  ['MM', 'Myanmar', 21.9162, 95.956],
  ['NA', 'Namibia', -22.9576, 18.4904],
  ['NR', 'Nauru', -0.5228, 166.9315],
  ['NP', 'Nepal', 28.3949, 84.124],
  ['NL', 'Netherlands', 52.1326, 5.2913],
  ['NZ', 'New Zealand', -40.9006, 174.886],
  ['NI', 'Nicaragua', 12.8654, -85.2072],
  ['NE', 'Niger', 17.6078, 8.0817],
  ['NG', 'Nigeria', 9.082, 8.6753],
  ['KP', 'North Korea', 40.3399, 127.5101],
  ['MK', 'North Macedonia', 41.6086, 21.7453],
  ['NO', 'Norway', 60.472, 8.4689],
  ['OM', 'Oman', 21.4735, 55.9754],
  ['PK', 'Pakistan', 30.3753, 69.3451],
  ['PW', 'Palau', 7.515, 134.5825],
  ['PS', 'Palestine', 31.9522, 35.2332],
  ['PA', 'Panama', 8.538, -80.7821],
  ['PG', 'Papua New Guinea', -6.315, 143.9555],
  ['PY', 'Paraguay', -23.4425, -58.4438],
  ['PE', 'Peru', -9.19, -75.0152],
  ['PH', 'Philippines', 12.8797, 121.774],
  ['PL', 'Poland', 51.9194, 19.1451],
  ['PT', 'Portugal', 39.3999, -8.2245],
  ['PR', 'Puerto Rico', 18.2208, -66.5901],
  ['QA', 'Qatar', 25.3548, 51.1839],
  ['RO', 'Romania', 45.9432, 24.9668],
  ['RU', 'Russia', 61.524, 105.3188],
  ['RW', 'Rwanda', -1.9403, 29.8739],
  ['KN', 'Saint Kitts and Nevis', 17.3578, -62.783],
  ['LC', 'Saint Lucia', 13.9094, -60.9789],
  ['VC', 'Saint Vincent and the Grenadines', 12.9843, -61.2872],
  ['WS', 'Samoa', -13.759, -172.1046],
  ['SM', 'San Marino', 43.9424, 12.4578],
  ['ST', 'São Tomé and Príncipe', 0.1864, 6.6131],
  ['SA', 'Saudi Arabia', 23.8859, 45.0792],
  ['SN', 'Senegal', 14.4974, -14.4524],
  ['RS', 'Serbia', 44.0165, 21.0059],
  ['SC', 'Seychelles', -4.6796, 55.492],
  ['SL', 'Sierra Leone', 8.4606, -11.7799],
  ['SG', 'Singapore', 1.3521, 103.8198],
  ['SK', 'Slovakia', 48.669, 19.699],
  ['SI', 'Slovenia', 46.1512, 14.9955],
  ['SB', 'Solomon Islands', -9.6457, 160.1562],
  ['SO', 'Somalia', 5.1521, 46.1996],
  ['ZA', 'South Africa', -30.5595, 22.9375],
  ['KR', 'South Korea', 35.9078, 127.7669, ['Korea', 'Republic of Korea']],
  ['SS', 'South Sudan', 6.877, 31.307],
  ['ES', 'Spain', 40.4637, -3.7492],
  ['LK', 'Sri Lanka', 7.8731, 80.7718],
  ['SD', 'Sudan', 12.8628, 30.2176],
  ['SR', 'Suriname', 3.9193, -56.0278],
  ['SE', 'Sweden', 60.1282, 18.6435],
  ['CH', 'Switzerland', 46.8182, 8.2275],
  ['SY', 'Syria', 34.8021, 38.9968],
  ['TW', 'Taiwan', 23.6978, 120.9605],
  ['TJ', 'Tajikistan', 38.861, 71.2761],
  ['TZ', 'Tanzania', -6.369, 34.8888],
  ['TH', 'Thailand', 15.87, 100.9925],
  ['TL', 'Timor-Leste', -8.8742, 125.7275],
  ['TG', 'Togo', 8.6195, 0.8248],
  ['TO', 'Tonga', -21.179, -175.1982],
  ['TT', 'Trinidad and Tobago', 10.6918, -61.2225],
  ['TN', 'Tunisia', 33.8869, 9.5375],
  ['TR', 'Türkiye', 38.9637, 35.2433, ['Turkey']],
  ['TM', 'Turkmenistan', 38.9697, 59.5563],
  ['TV', 'Tuvalu', -7.1095, 177.6493],
  ['UG', 'Uganda', 1.3733, 32.2903],
  ['UA', 'Ukraine', 48.3794, 31.1656],
  ['AE', 'United Arab Emirates', 23.4241, 53.8478, ['UAE']],
  ['GB', 'United Kingdom', 55.3781, -3.436, ['UK', 'Britain', 'Great Britain', 'England']],
  ['US', 'United States', 37.0902, -95.7129, ['USA', 'America', 'United States of America']],
  ['UY', 'Uruguay', -32.5228, -55.7658],
  ['UZ', 'Uzbekistan', 41.3775, 64.5853],
  ['VU', 'Vanuatu', -15.3767, 166.9592],
  ['VA', 'Vatican City', 41.9029, 12.4534],
  ['VE', 'Venezuela', 6.4238, -66.5897],
  ['VN', 'Vietnam', 14.0583, 108.2772],
  ['YE', 'Yemen', 15.5527, 48.5164],
  ['ZM', 'Zambia', -13.1339, 27.8493],
  ['ZW', 'Zimbabwe', -19.0154, 29.1549],
];

export const ALL_WORLD_COUNTRIES: WorldCountryMeta[] = RAW_WORLD_COUNTRIES.map(
  ([code, name, lat, lng, aliases]) => ({
    code,
    name,
    flag: countryCodeToFlag(code),
    lat,
    lng,
    aliases,
  })
).sort((a, b) => a.name.localeCompare(b.name));

const COUNTRY_BY_CODE = new Map<string, WorldCountryMeta>();
const COUNTRY_BY_NAME = new Map<string, WorldCountryMeta>();
for (const c of ALL_WORLD_COUNTRIES) {
  COUNTRY_BY_CODE.set(c.code.toUpperCase(), c);
  COUNTRY_BY_NAME.set(c.name.toLowerCase(), c);
  for (const alias of c.aliases || []) {
    COUNTRY_BY_NAME.set(alias.toLowerCase(), c);
  }
}

export const POPULAR_CITIES_BY_COUNTRY: Record<
  string,
  Array<{ name: string; lat?: number; lng?: number }>
> = {
  JP: [
    { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
    { name: 'Osaka', lat: 34.6937, lng: 135.5023 },
    { name: 'Kyoto', lat: 35.0116, lng: 135.7681 },
    { name: 'Yokohama', lat: 35.4437, lng: 139.638 },
    { name: 'Sapporo', lat: 43.0618, lng: 141.3545 },
    { name: 'Fukuoka', lat: 33.5902, lng: 130.4017 },
    { name: 'Nagoya', lat: 35.1815, lng: 136.9066 },
    { name: 'Hiroshima', lat: 34.3853, lng: 132.4553 },
    { name: 'Kobe', lat: 34.6901, lng: 135.1955 },
    { name: 'Sendai', lat: 38.2682, lng: 140.8694 },
    { name: 'Nara', lat: 34.6851, lng: 135.8048 },
    { name: 'Kanazawa', lat: 36.5613, lng: 136.6562 },
  ],
  NP: [
    { name: 'Kathmandu', lat: 27.7172, lng: 85.324 },
    { name: 'Pokhara', lat: 28.2096, lng: 83.9856 },
    { name: 'Lalitpur', lat: 27.6644, lng: 85.3188 },
    { name: 'Bhaktapur', lat: 27.671, lng: 85.4298 },
    { name: 'Biratnagar', lat: 26.4525, lng: 87.2718 },
    { name: 'Bharatpur', lat: 27.6833, lng: 84.4333 },
    { name: 'Butwal', lat: 27.7006, lng: 83.4484 },
    { name: 'Birgunj', lat: 27.0104, lng: 84.8777 },
    { name: 'Dharan', lat: 26.8065, lng: 87.2846 },
    { name: 'Nepalgunj', lat: 28.05, lng: 81.6167 },
    { name: 'Janakpur', lat: 26.7271, lng: 85.9407 },
  ],
  TH: [
    { name: 'Bangkok', lat: 13.7563, lng: 100.5018 },
    { name: 'Chiang Mai', lat: 18.7883, lng: 98.9853 },
    { name: 'Phuket', lat: 7.8804, lng: 98.3923 },
    { name: 'Pattaya', lat: 12.9236, lng: 100.8825 },
    { name: 'Krabi', lat: 8.0863, lng: 98.9063 },
    { name: 'Hat Yai', lat: 7.0084, lng: 100.4747 },
  ],
  IN: [
    { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
    { name: 'New Delhi', lat: 28.6139, lng: 77.209 },
    { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
    { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
    { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
    { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
    { name: 'Jaipur', lat: 26.9124, lng: 75.7873 },
    { name: 'Kochi', lat: 9.9312, lng: 76.2673 },
    { name: 'Amritsar', lat: 31.634, lng: 74.8723 },
  ],
  US: [
    { name: 'New York', lat: 40.7128, lng: -74.006 },
    { name: 'Los Angeles', lat: 34.0522, lng: -118.2437 },
    { name: 'Chicago', lat: 41.8781, lng: -87.6298 },
    { name: 'San Francisco', lat: 37.7749, lng: -122.4194 },
    { name: 'Austin', lat: 30.2672, lng: -97.7431 },
    { name: 'New Orleans', lat: 29.9511, lng: -90.0715 },
    { name: 'Seattle', lat: 47.6062, lng: -122.3321 },
    { name: 'Miami', lat: 25.7617, lng: -80.1918 },
    { name: 'Honolulu', lat: 21.3069, lng: -157.8583 },
  ],
  GB: [
    { name: 'London', lat: 51.5072, lng: -0.1276 },
    { name: 'Edinburgh', lat: 55.9533, lng: -3.1883 },
    { name: 'Manchester', lat: 53.4808, lng: -2.2426 },
    { name: 'Birmingham', lat: 52.4862, lng: -1.8904 },
    { name: 'Glasgow', lat: 55.8642, lng: -4.2518 },
    { name: 'Liverpool', lat: 53.4084, lng: -2.9916 },
  ],
  FR: [
    { name: 'Paris', lat: 48.8566, lng: 2.3522 },
    { name: 'Lyon', lat: 45.764, lng: 4.8357 },
    { name: 'Marseille', lat: 43.2965, lng: 5.3698 },
    { name: 'Nice', lat: 43.7102, lng: 7.262 },
    { name: 'Bordeaux', lat: 44.8378, lng: -0.5792 },
  ],
  IT: [
    { name: 'Rome', lat: 41.9028, lng: 12.4964 },
    { name: 'Milan', lat: 45.4642, lng: 9.19 },
    { name: 'Naples', lat: 40.8518, lng: 14.2681 },
    { name: 'Florence', lat: 43.7696, lng: 11.2558 },
    { name: 'Bologna', lat: 44.4949, lng: 11.3426 },
    { name: 'Venice', lat: 45.4408, lng: 12.3155 },
  ],
  KR: [
    { name: 'Seoul', lat: 37.5665, lng: 126.978 },
    { name: 'Busan', lat: 35.1796, lng: 129.0756 },
    { name: 'Jeonju', lat: 35.8242, lng: 127.148 },
    { name: 'Jeju City', lat: 33.4996, lng: 126.5312 },
    { name: 'Incheon', lat: 37.4563, lng: 126.7052 },
  ],
  CN: [
    { name: 'Beijing', lat: 39.9042, lng: 116.4074 },
    { name: 'Shanghai', lat: 31.2304, lng: 121.4737 },
    { name: 'Chengdu', lat: 30.5728, lng: 104.0668 },
    { name: 'Guangzhou', lat: 23.1291, lng: 113.2644 },
    { name: "Xi'an", lat: 34.3416, lng: 108.9398 },
    { name: 'Chongqing', lat: 29.563, lng: 106.5516 },
  ],
  TW: [
    { name: 'Taipei', lat: 25.033, lng: 121.5654 },
    { name: 'Tainan', lat: 22.9997, lng: 120.227 },
    { name: 'Taichung', lat: 24.1477, lng: 120.6736 },
    { name: 'Kaohsiung', lat: 22.6273, lng: 120.3014 },
  ],
  ES: [
    { name: 'Madrid', lat: 40.4168, lng: -3.7038 },
    { name: 'Barcelona', lat: 41.3874, lng: 2.1686 },
    { name: 'San Sebastián', lat: 43.3183, lng: -1.9812 },
    { name: 'Seville', lat: 37.3891, lng: -5.9845 },
    { name: 'Valencia', lat: 39.4699, lng: -0.3763 },
  ],
  DE: [
    { name: 'Berlin', lat: 52.52, lng: 13.405 },
    { name: 'Munich', lat: 48.1351, lng: 11.582 },
    { name: 'Hamburg', lat: 53.5511, lng: 9.9937 },
    { name: 'Frankfurt', lat: 50.1109, lng: 8.6821 },
    { name: 'Cologne', lat: 50.9375, lng: 6.9603 },
  ],
  PT: [
    { name: 'Lisbon', lat: 38.7223, lng: -9.1393 },
    { name: 'Porto', lat: 41.1579, lng: -8.6291 },
    { name: 'Faro', lat: 37.0194, lng: -7.9304 },
  ],
  TR: [
    { name: 'Istanbul', lat: 41.0082, lng: 28.9784 },
    { name: 'Ankara', lat: 39.9334, lng: 32.8597 },
    { name: 'Izmir', lat: 38.4237, lng: 27.1428 },
    { name: 'Gaziantep', lat: 37.0662, lng: 37.3833 },
  ],
  ID: [
    { name: 'Jakarta', lat: -6.2088, lng: 106.8456 },
    { name: 'Yogyakarta', lat: -7.7956, lng: 110.3695 },
    { name: 'Ubud', lat: -8.5069, lng: 115.2625 },
    { name: 'Bandung', lat: -6.9175, lng: 107.6191 },
    { name: 'Surabaya', lat: -7.2575, lng: 112.7521 },
  ],
  VN: [
    { name: 'Hanoi', lat: 21.0278, lng: 105.8342 },
    { name: 'Ho Chi Minh City', lat: 10.8231, lng: 106.6297 },
    { name: 'Hoi An', lat: 15.8801, lng: 108.338 },
    { name: 'Da Nang', lat: 16.0544, lng: 108.2022 },
  ],
  MY: [
    { name: 'Kuala Lumpur', lat: 3.139, lng: 101.6869 },
    { name: 'George Town', lat: 5.4141, lng: 100.3288 },
    { name: 'Malacca', lat: 2.1896, lng: 102.2501 },
    { name: 'Ipoh', lat: 4.5975, lng: 101.0901 },
  ],
  SG: [{ name: 'Singapore', lat: 1.3521, lng: 103.8198 }],
  PH: [
    { name: 'Manila', lat: 14.5995, lng: 120.9842 },
    { name: 'Cebu City', lat: 10.3157, lng: 123.8854 },
    { name: 'Davao City', lat: 7.1907, lng: 125.4553 },
  ],
  PK: [
    { name: 'Lahore', lat: 31.5204, lng: 74.3587 },
    { name: 'Karachi', lat: 24.8607, lng: 67.0011 },
    { name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
    { name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  ],
  BD: [
    { name: 'Dhaka', lat: 23.8103, lng: 90.4125 },
    { name: 'Chattogram', lat: 22.3569, lng: 91.7832 },
    { name: 'Sylhet', lat: 24.8949, lng: 91.8687 },
  ],
  LK: [
    { name: 'Colombo', lat: 6.9271, lng: 79.8612 },
    { name: 'Kandy', lat: 7.2906, lng: 80.6337 },
    { name: 'Galle', lat: 6.0535, lng: 80.221 },
  ],
  AE: [
    { name: 'Dubai', lat: 25.2048, lng: 55.2708 },
    { name: 'Abu Dhabi', lat: 24.4539, lng: 54.3773 },
    { name: 'Sharjah', lat: 25.3463, lng: 55.4209 },
  ],
  SA: [
    { name: 'Riyadh', lat: 24.7136, lng: 46.6753 },
    { name: 'Jeddah', lat: 21.4858, lng: 39.1925 },
  ],
  AU: [
    { name: 'Sydney', lat: -33.8688, lng: 151.2093 },
    { name: 'Melbourne', lat: -37.8136, lng: 144.9631 },
    { name: 'Brisbane', lat: -27.4698, lng: 153.0251 },
    { name: 'Perth', lat: -31.9505, lng: 115.8605 },
  ],
  CA: [
    { name: 'Toronto', lat: 43.6532, lng: -79.3832 },
    { name: 'Vancouver', lat: 49.2827, lng: -123.1207 },
    { name: 'Montreal', lat: 45.5017, lng: -73.5673 },
    { name: 'Calgary', lat: 51.0447, lng: -114.0719 },
  ],
  MX: [
    { name: 'Mexico City', lat: 19.4326, lng: -99.1332 },
    { name: 'Oaxaca', lat: 17.0732, lng: -96.7266 },
    { name: 'Guadalajara', lat: 20.6597, lng: -103.3496 },
    { name: 'Mérida', lat: 20.9674, lng: -89.5926 },
  ],
  BR: [
    { name: 'São Paulo', lat: -23.5505, lng: -46.6333 },
    { name: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729 },
    { name: 'Salvador', lat: -12.9777, lng: -38.5016 },
  ],
  PE: [
    { name: 'Lima', lat: -12.0464, lng: -77.0428 },
    { name: 'Cusco', lat: -13.5319, lng: -71.9675 },
  ],
  AR: [
    { name: 'Buenos Aires', lat: -34.6037, lng: -58.3816 },
    { name: 'Mendoza', lat: -32.8895, lng: -68.8458 },
  ],
  MA: [
    { name: 'Marrakesh', lat: 31.6295, lng: -7.9811 },
    { name: 'Fez', lat: 34.0181, lng: -5.0078 },
    { name: 'Casablanca', lat: 33.5731, lng: -7.5898 },
  ],
  EG: [
    { name: 'Cairo', lat: 30.0444, lng: 31.2357 },
    { name: 'Alexandria', lat: 31.2001, lng: 29.9187 },
  ],
  NG: [
    { name: 'Lagos', lat: 6.5244, lng: 3.3792 },
    { name: 'Abuja', lat: 9.0765, lng: 7.3986 },
  ],
  KE: [
    { name: 'Nairobi', lat: -1.2921, lng: 36.8219 },
    { name: 'Mombasa', lat: -4.0435, lng: 39.6682 },
  ],
  ZA: [
    { name: 'Cape Town', lat: -33.9249, lng: 18.4241 },
    { name: 'Johannesburg', lat: -26.2041, lng: 28.0473 },
  ],
  NZ: [
    { name: 'Auckland', lat: -36.8509, lng: 174.7645 },
    { name: 'Wellington', lat: -41.2865, lng: 174.7762 },
  ],
  GR: [
    { name: 'Athens', lat: 37.9838, lng: 23.7275 },
    { name: 'Thessaloniki', lat: 40.6401, lng: 22.9444 },
  ],
  NL: [
    { name: 'Amsterdam', lat: 52.3676, lng: 4.9041 },
    { name: 'Rotterdam', lat: 51.9244, lng: 4.4777 },
  ],
  CH: [
    { name: 'Zurich', lat: 47.3769, lng: 8.5417 },
    { name: 'Geneva', lat: 46.2044, lng: 6.1432 },
  ],
  AT: [
    { name: 'Vienna', lat: 48.2082, lng: 16.3738 },
    { name: 'Salzburg', lat: 47.8095, lng: 13.055 },
  ],
  HK: [{ name: 'Hong Kong', lat: 22.3193, lng: 114.1694 }],
  QA: [{ name: 'Doha', lat: 25.2854, lng: 51.531 }],
  LB: [{ name: 'Beirut', lat: 33.8938, lng: 35.5018 }],
  ET: [{ name: 'Addis Ababa', lat: 9.0054, lng: 38.7636 }],
};

export function findCountryMeta(countryNameOrCode?: string): WorldCountryMeta | null {
  if (!countryNameOrCode) return null;
  const trimmed = countryNameOrCode.trim();
  if (!trimmed) return null;
  const byCode = COUNTRY_BY_CODE.get(trimmed.toUpperCase());
  if (byCode) return byCode;
  const byName = COUNTRY_BY_NAME.get(trimmed.toLowerCase());
  if (byName) return byName;
  const partial = ALL_WORLD_COUNTRIES.find((c) =>
    c.name.toLowerCase().includes(trimmed.toLowerCase())
  );
  return partial || null;
}

export function searchWorldCountries(query: string): WorldCountryMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return ALL_WORLD_COUNTRIES;
  return ALL_WORLD_COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase() === q ||
      (c.aliases || []).some((a) => a.toLowerCase().includes(q))
  );
}

export function findCityMeta(
  cityName?: string,
  countryCodeOrName?: string
): WorldCityOption | null {
  const q = (cityName || '').trim().toLowerCase();
  if (!q) return null;

  const countryMeta = findCountryMeta(countryCodeOrName);
  if (countryMeta) {
    const list = POPULAR_CITIES_BY_COUNTRY[countryMeta.code] || [];
    const hit = list.find((item) => item.name.toLowerCase() === q);
    if (hit) {
      return {
        city: hit.name,
        country: countryMeta.name,
        countryCode: countryMeta.code,
        flag: countryMeta.flag,
        lat: hit.lat,
        lng: hit.lng,
      };
    }
  }

  for (const [code, cities] of Object.entries(POPULAR_CITIES_BY_COUNTRY)) {
    const hit = cities.find((item) => item.name.toLowerCase() === q);
    if (hit) {
      const c = COUNTRY_BY_CODE.get(code);
      return {
        city: hit.name,
        country: c?.name || code,
        countryCode: code,
        flag: c?.flag || countryCodeToFlag(code),
        lat: hit.lat,
        lng: hit.lng,
      };
    }
  }
  return null;
}

export function getCitiesForCountry(
  countryCodeOrName?: string,
  query = ''
): WorldCityOption[] {
  const q = query.trim().toLowerCase();
  const countryMeta = findCountryMeta(countryCodeOrName);

  if (countryMeta) {
    const list = POPULAR_CITIES_BY_COUNTRY[countryMeta.code] || [];
    return list
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => ({
        city: c.name,
        country: countryMeta.name,
        countryCode: countryMeta.code,
        flag: countryMeta.flag,
        lat: c.lat,
        lng: c.lng,
      }));
  }

  // If no country selected yet, search across all curated global cities
  const results: WorldCityOption[] = [];
  for (const [code, cities] of Object.entries(POPULAR_CITIES_BY_COUNTRY)) {
    const meta = COUNTRY_BY_CODE.get(code);
    for (const c of cities) {
      if (
        !q ||
        c.name.toLowerCase().includes(q) ||
        meta?.name.toLowerCase().includes(q)
      ) {
        results.push({
          city: c.name,
          country: meta?.name || code,
          countryCode: code,
          flag: meta?.flag || countryCodeToFlag(code),
          lat: c.lat,
          lng: c.lng,
        });
      }
    }
  }
  return results.slice(0, 40);
}
