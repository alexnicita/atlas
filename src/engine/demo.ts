import type { Monthly, Profile } from '../types'

// Hand-written fictional building blocks, independent of any account or export.
const first = [
  'Ari',
  'Bina',
  'Cleo',
  'Dara',
  'Eiko',
  'Finn',
  'Gia',
  'Hugo',
  'Inés',
  'Jo',
  'Kian',
  'Léa',
  'Miro',
  'Nia',
  'Oren',
  'Pia',
  'Quin',
  'Remy',
  'Sora',
  'Teo',
  'Uma',
  'Vera',
  'Wren',
  'Xavi',
  'Yara',
  'Zia',
  'Asha',
  'Elio',
  'June',
  'Min',
  'Neve',
  'Luca',
]
const surnames = [
  'Avenlow',
  'Briarch',
  'Calderay',
  'Dunmere',
  'Elwick',
  'Fellorn',
  'Galenby',
  'Hestrell',
  'Irelune',
  'Jorren',
  'Kestrelle',
  'Linnetree',
  'Merroway',
  'Norvale',
  'Orrenby',
  'Pellwyn',
  'Quillmere',
  'Rooken',
  'Solwyn',
  'Tarnwick',
  'Umberly',
  'Vellin',
  'Wynfall',
  'Zellaro',
  'Alleryn',
  'Cindrel',
  'Dovewick',
  'Everlen',
  'Farrowell',
  'Holliven',
  'Kilvare',
  'Lowenby',
]

const families = [
  {
    firms: [
      'Oboe Circuit',
      'Firbell Systems',
      'Plover Relay',
      'Amber Tern',
      'Echo Thicket',
      'Mossrift',
    ],
    titles: [
      'Software Engineer',
      'Platform Engineer',
      'Engineering Manager',
      'Principal Software Engineer',
      'Systems Engineer',
      'Infrastructure Engineer',
      'Engineering Director',
      'Data Platform Engineer',
    ],
  },
  {
    firms: ['Ink Meadow', 'Velvet Abacus', 'Moonspool', 'Papercove', 'Ruby Stencil', 'Finch Loom'],
    titles: [
      'Product Designer',
      'Graphic Designer',
      'Design Director',
      'Brand Designer',
      'Visual Designer',
      'UX Designer',
      'Design Researcher',
      'Design Systems Lead',
    ],
  },
  {
    firms: [
      'Sorrel Orbit',
      'Blue Yarrow Works',
      'Kite Vessel',
      'Grove Dial',
      'Olive Radar',
      'Sunlace',
    ],
    titles: [
      'Product Manager',
      'Product Director',
      'Product Strategist',
      'Product Owner',
      'Head of Product',
      'Product Operations Lead',
      'Product Analyst',
      'Technical Product Manager',
    ],
  },
  {
    firms: [
      'Cloudberry Lens',
      'Petal Array',
      'Elm Prism',
      'Lichen Wave',
      'Mist Alchemy',
      'Hazel Comet',
    ],
    titles: [
      'Research Scientist',
      'Applied Scientist',
      'Data Scientist',
      'Research Fellow',
      'Research Director',
      'Research Engineer',
      'Principal Scientist',
      'Data Science Lead',
    ],
  },
  {
    firms: [
      'Spruce Treasury',
      'Stonefruit Capital',
      'Raven Ledger',
      'Orbit Acorn',
      'Inset Pine',
      'Orchid Dock',
    ],
    titles: [
      'Investment Analyst',
      'Investment Associate',
      'Investment Partner',
      'Portfolio Manager',
      'Investment Director',
      'Portfolio Analyst',
      'Venture Partner',
      'Investment Research Lead',
    ],
  },
  {
    firms: [
      'Mica Parade',
      'Treetop Ribbon',
      'Tandem Sparrow',
      'Rustle Seed',
      'Wool Comet',
      'Dawnbrick',
    ],
    titles: [
      'Talent Partner',
      'Talent Acquisition Specialist',
      'Technical Recruiter',
      'Head of Talent',
      'Recruiting Coordinator',
      'Talent Scout',
      'Recruiting Manager',
      'Talent Operations Lead',
    ],
  },
  {
    firms: [
      'Bramble Signal',
      'Lemon Sails',
      'Opal Parade',
      'Murmur Owl',
      'Garnet Reeds',
      'Flosswood',
    ],
    titles: [
      'Marketing Director',
      'Growth Marketing Lead',
      'Marketing Manager',
      'Brand Strategist',
      'Content Marketing Lead',
      'Brand Marketing Manager',
      'Marketing Analyst',
      'Product Marketing Lead',
    ],
  },
  {
    firms: [
      'Glimmer Span',
      'Northlight Plum',
      'Fanfare Path',
      'Seaglass Horn',
      'Trellis Torch',
      'Foamsong',
    ],
    titles: [
      'Account Executive',
      'Sales Director',
      'Sales Engineer',
      'Sales Development Representative',
      'Account Manager',
      'Enterprise Sales Lead',
      'Head of Sales',
      'Sales Operations Manager',
    ],
  },
  {
    firms: [
      'Claybolt',
      'Sundial Feather',
      'Oak Current',
      'Oar Compass',
      'Puffin Climb',
      'Argent Petal',
    ],
    titles: [
      'Operations Manager',
      'Operations Analyst',
      'Operations Director',
      'Business Operations Lead',
      'Logistics Manager',
      'Operations Coordinator',
      'Logistics Analyst',
      'Head of Operations',
    ],
  },
  {
    firms: [
      'Hearth Choir',
      'Ginger Quill',
      'Chalkwing',
      'Jade Bookmark',
      'Tinsel Ridge',
      'Copper Fable',
    ],
    titles: [
      'Learning Designer',
      'Learning Engineer',
      'Education Director',
      'Learning Specialist',
      'Education Coordinator',
      'Head of Learning',
      'Learning Consultant',
      'Education Researcher',
    ],
  },
]

const monthKey = (m: number) =>
  `${2020 + Math.floor(m / 12)}-${String(1 + (m % 12)).padStart(2, '0')}`
const dayKey = (m: number, d: number) => `${monthKey(m)}-${String(d).padStart(2, '0')}`

export function demoProfiles(): Profile[] {
  // Reset on each call so toggling the demo always returns a fresh, identical network.
  let seed = 19871
  function roll(bound: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * bound)
  }

  // Sample without replacement to keep names unique.
  const names = first.flatMap((a) => surnames.map((b) => a + ' ' + b))
  const profiles: Profile[] = []
  const months = 72
  for (const family of families) {
    const scale = 0.65 + roll(100) / 100
    family.firms.forEach((company, index) => {
      const size = Math.ceil([12, 9, 6, 4, 2, 1][index] * scale) + roll(3)
      const cohort = roll(months - 6)
      for (let i = 0; i < size; i++) {
        // People at the same firm tend to arrive together, often in related roles.
        const sector = roll(6) === 0 ? families[roll(families.length)] : family
        const role = sector.titles[roll(sector.titles.length)]
        const start = roll(3) === 0 ? cohort + roll(7) : roll(months)
        const day = 1 + roll(28)
        const date = dayKey(start, day)
        const activity: Monthly[] = []
        let sent = 0
        let received = 0
        let last = ''

        // Some introductions lead to one message, a few to recurring exchanges.
        // Give both sides a shared intensity without forcing exact symmetry.
        const draw = roll(100)
        const kind =
          draw < 46
            ? 'quiet'
            : draw < 57
              ? 'received'
              : draw < 72
                ? 'sent'
                : draw < 93
                  ? 'brief'
                  : 'recurring'
        const limit =
          kind === 'quiet'
            ? 0
            : kind === 'brief'
              ? 1 + roll(4)
              : kind === 'recurring'
                ? 6 + roll(18)
                : 1
        let month = start + (roll(5) === 0 ? roll(months - start) : 0)
        while (activity.length < limit && month < months) {
          const intensity = roll(kind === 'recurring' ? 12 : 4)
          const outgoing = kind === 'received' ? 0 : 1 + intensity + roll(3)
          const incoming = kind === 'sent' ? 0 : 1 + intensity + roll(4)
          activity.push([monthKey(month), outgoing, incoming])
          sent += outgoing
          received += incoming
          const floor = month === start ? day : 1
          last = dayKey(month, floor + roll(29 - floor))
          month += 1 + roll(4)
        }

        const id = profiles.length
        const name = names.splice(roll(names.length), 1)[0]
        profiles.push({ id, name, company, role, url: '', date, sent, received, last, activity })
      }
    })
  }
  return profiles
}
