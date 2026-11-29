import {
  allOf,
  anyOf,
  backpack,
  book,
  bottle,
  clothing,
  described,
  fromBrand,
  headphones,
  inCategory,
  jkuMerch,
  laptop,
  mug,
  named,
  not,
  rainGear,
  stationery,
  summerOnly,
  taggedAs,
  winterOnly,
  withAttribute,
  type Case,
  type Matcher,
} from "./semantic-support";

export interface Group {
  title: string;
  /** Why this class of query is worth testing. */
  why: string;
  cases: Case[];
}

const top = (k: number, matches: Matcher) => ({ k, matches });
// Where the catalog has only a few matches, `n` of the top `k` is a strong
// claim (for example 2 of 201 products), so `k` keeps one rank of room beyond
// where the model puts them today, to survive CPU differences.
const atLeast = (n: number, k: number, matches: Matcher) => ({ n, k, matches });

const footwear = named(/sneakers|shoes|boots|slippers/i);
const paperNotebook = named(/notebook a5|moleskine|leuchtturm|rhodia/i);
const goodLaptopFor1000Euro = allOf(
  laptop,
  (product) => product.minPrice <= 100_000,
);

// Typos: one lenient case that records where the model recovers and one strict
// case that records that it does not recover at the top.
function typo(query: string, matches: Matcher, recovers: number): Case[] {
  return [
    {
      name: `${query}: the intended product shows up in the top ${recovers}`,
      query,
      expect: { anyOfTopK: top(recovers, matches) },
    },
    {
      name: `${query}: the intended product is among the first two results`,
      query,
      expect: { anyOfTopK: top(2, matches) },
      gap: "the intended product is not in the top two: other products that share a word piece with the typo outrank it",
    },
  ];
}

export const groups: Group[] = [
  {
    title: "seasonal and contextual queries",
    why: "Shoppers describe a situation, not a product. The model has to connect 'summer' or 'rainy' to the catalog descriptions on its own.",
    cases: [
      {
        name: "summer outfit ranks warm-weather clothes first and no winter-only clothes",
        query: "summer outfit",
        expect: {
          anyOfTopK: top(3, summerOnly),
          noneOfTopK: top(5, winterOnly),
          before: { first: summerOnly, then: winterOnly },
        },
      },
      {
        name: "winter clothes ranks cold-weather clothes first and no summer-only clothes",
        query: "winter clothes",
        expect: {
          anyOfTopK: top(3, winterOnly),
          noneOfTopK: top(4, summerOnly),
          before: { first: winterOnly, then: summerOnly },
        },
      },
      {
        name: "something for rainy days finds rain gear",
        query: "something for rainy days",
        expect: { minInTopK: atLeast(2, 3, rainGear) },
      },
      {
        name: "what to wear to hike finds hiking footwear",
        query: "what to wear to hike",
        expect: { anyOfTopK: top(3, named(/hiking boots|trail running/i)) },
      },
      {
        name: "cold weather finds winter clothes and no summer-only clothes",
        query: "cold weather",
        expect: {
          anyOfTopK: top(3, winterOnly),
          noneOfTopK: top(5, summerOnly),
        },
      },
      {
        name: "outfit for a job interview finds smart clothes",
        query: "outfit for a job interview",
        expect: {
          anyOfTopK: top(3, named(/oxford|trousers|merino|polo|chino/i)),
        },
      },
      {
        name: "outfit for a job interview does not offer a beanie or sweatpants",
        query: "outfit for a job interview",
        expect: {
          noneOfTopK: top(6, named(/beanie|sweatpants|slippers|joggers/i)),
        },
        gap: "ranks 'Beanie Cuffed Wool' in the top 5, matching the shared word 'wool' rather than the occasion",
      },
      {
        name: "a light jacket for summer does not offer the winter down jacket",
        query: "light jacket for summer",
        expect: { noneOfTopK: top(4, winterOnly) },
        gap: "ranks 'Winter Down Jacket Insulated' in the top 3: 'jacket' outweighs 'summer' and 'light'",
      },
    ],
  },
  {
    title: "synonyms and similar words",
    why: "The catalog says 'Backpack' and 'Headphones'. Shoppers say 'rucksack', 'earphones' or 'trainers'. Literal search misses these, which is the reason for semantic search.",
    cases: [
      {
        name: "laptop ranks laptops first",
        query: "laptop",
        expect: { allOfTopK: top(5, laptop) },
      },
      {
        name: "notebook computer finds laptops, not paper notebooks",
        query: "notebook computer",
        expect: {
          minInTopK: atLeast(4, 5, laptop),
          noneOfTopK: top(4, paperNotebook),
        },
      },
      {
        name: "portable computer finds a laptop in the top three",
        query: "portable computer",
        expect: { anyOfTopK: top(3, laptop) },
        gap: "ranks portable SSDs and a webcam first; no laptop in the top 3",
      },
      {
        name: "sneakers finds the sneakers",
        query: "sneakers",
        expect: { anyOfTopK: top(3, named(/sneakers|running shoes/i)) },
      },
      {
        name: "trainers finds shoes (British English for sneakers)",
        query: "trainers",
        expect: { anyOfTopK: top(5, named(/sneakers|shoes|boots/i)) },
        gap: "programming books and a tracksuit rank first; no shoes in the top 8",
      },
      {
        name: "sweater finds the sweater",
        query: "sweater",
        expect: { anyOfTopK: top(3, named(/sweater/i)) },
      },
      {
        name: "pullover finds the pullover hoodie",
        query: "pullover",
        expect: { anyOfTopK: top(3, named(/pullover|hoodie|sweater/i)) },
      },
      {
        name: "jumper finds a sweater or hoodie (British English)",
        query: "jumper",
        expect: {
          anyOfTopK: top(10, named(/sweater|hoodie|cardigan|pullover|fleece/i)),
        },
        gap: "no knitwear in the top 10; 'Cargo Joggers' ranks first",
      },
      {
        name: "headset finds headphones or a headset",
        query: "headset",
        expect: { anyOfTopK: top(3, headphones) },
      },
      {
        name: "earphones finds earbuds or headphones",
        query: "earphones",
        expect: { anyOfTopK: top(3, anyOf(headphones, named(/airpods/i))) },
      },
      {
        name: "headphones finds headphones",
        query: "headphones",
        expect: { anyOfTopK: top(3, headphones) },
      },
      {
        name: "rucksack finds a backpack (synonym)",
        query: "rucksack",
        expect: { anyOfTopK: top(3, backpack) },
      },
      {
        name: "backpack ranks backpacks first",
        query: "backpack",
        expect: { minInTopK: atLeast(4, 5, backpack) },
      },
      {
        name: "course book finds textbooks only",
        query: "course book",
        expect: { allOfTopK: top(5, book) },
      },
      {
        name: "textbook finds textbooks only",
        query: "textbook",
        expect: { allOfTopK: top(5, book) },
      },
      {
        name: "pen finds a pen",
        query: "pen",
        expect: { anyOfTopK: top(3, named(/\bpen\b|ballpoint/i)) },
      },
      {
        name: "ballpoint finds the ballpoint pens",
        query: "ballpoint",
        expect: { minInTopK: atLeast(2, 5, named(/ballpoint/i)) },
      },
      {
        name: "tablet finds a tablet",
        query: "tablet",
        expect: { anyOfTopK: top(5, named(/tab s9|ipad/i)) },
      },
      {
        name: "budget ranks mostly budget-tagged products first",
        query: "budget",
        expect: { minInTopK: atLeast(5, 8, taggedAs("budget")) },
      },
      {
        name: "cheap ranks mostly budget-tagged products first",
        query: "cheap",
        expect: { minInTopK: atLeast(3, 5, taggedAs("budget")) },
        gap: "no budget-tagged product in the top 5: 'cheap' is a price judgment, and the passage only carries the tag word 'budget'",
      },
      {
        name: "affordable ranks mostly budget-tagged products first",
        query: "affordable",
        expect: { minInTopK: atLeast(4, 5, taggedAs("budget")) },
        gap: "only 2 budget-tagged products in the top 5, next to a premium Adobe subscription",
      },
      {
        name: "flask finds the flask",
        query: "flask",
        expect: { anyOfTopK: top(2, named(/flask/i)) },
      },
      {
        name: "water bottle finds bottles first",
        query: "water bottle",
        expect: { minInTopK: atLeast(3, 5, bottle) },
      },
      {
        name: "thermos finds a bottle or mug",
        query: "thermos",
        expect: { anyOfTopK: top(3, anyOf(bottle, mug)) },
        gap: "ranks 'Thermal Long Sleeve Base Layer' first; no bottle or mug in the top 3",
      },
    ],
  },
  {
    title: "typos and formatting",
    why: "Real queries contain typos, odd casing and stray punctuation. E5 tokenizes by word pieces, so a typo changes the tokens instead of being corrected.",
    cases: [
      ...typo("labtop", laptop, 10),
      ...typo("laptpo", laptop, 10),
      ...typo("laaptop", laptop, 10),
      ...typo("lpatop", laptop, 10),
      {
        name: "labtop for students: a laptop shows up in the top five",
        query: "labtop for students",
        expect: { anyOfTopK: top(5, laptop) },
        gap: "ranks software student licenses and a calculator first; no laptop in the top 5",
      },
      {
        name: "mackbook finds the MacBook",
        query: "mackbook",
        expect: { anyOfTopK: top(3, named(/macbook/i)) },
        gap: "the MacBook is not in the top 10; textbooks and a book-style case rank first",
      },
      {
        name: "headfones finds headphones",
        query: "headfones",
        expect: { anyOfTopK: top(3, headphones) },
      },
      {
        name: "backpak finds backpacks",
        query: "backpak",
        expect: { minInTopK: atLeast(4, 5, backpack) },
      },
      {
        name: "hoody (variant spelling) finds hoodies",
        query: "hoody",
        expect: { minInTopK: atLeast(4, 6, named(/hoodie/i)) },
      },
      {
        name: "hodie finds hoodies",
        query: "hodie",
        expect: { anyOfTopK: top(5, named(/hoodie/i)) },
        gap: "no hoodie in the top 5; music software and programming books rank first",
      },
      {
        name: "wireles mouse finds a mouse",
        query: "wireles mouse",
        expect: { anyOfTopK: top(3, named(/ mouse$/i)) },
      },
      {
        name: "ruck sack (split word) finds a backpack",
        query: "ruck sack",
        expect: { anyOfTopK: top(3, backpack) },
      },
      {
        name: "Back-Pack (hyphen and capitals) finds backpacks",
        query: "Back-Pack",
        expect: { minInTopK: atLeast(4, 5, backpack) },
      },
      {
        name: "LAPTOP in capitals still finds laptops",
        query: "LAPTOP",
        expect: { minInTopK: atLeast(4, 6, laptop) },
      },
      {
        name: "laptop!!! with trailing punctuation still finds laptops",
        query: "laptop!!!",
        expect: { minInTopK: atLeast(5, 6, laptop) },
      },
    ],
  },
  {
    title: "multilingual queries (JKU Linz)",
    why: "The students in Linz search in German. The catalog is English, and the model is multilingual, so German words must reach English products.",
    cases: [
      {
        name: "Rucksack finds a backpack",
        query: "Rucksack",
        expect: { anyOfTopK: top(3, backpack) },
      },
      {
        name: "Kopfhörer finds headphones",
        query: "Kopfhörer",
        expect: { anyOfTopK: top(3, headphones) },
      },
      {
        name: "Regenjacke finds the rain jacket",
        query: "Regenjacke",
        expect: { anyOfTopK: top(3, named(/rain jacket/i)) },
      },
      {
        name: "Regenschirm finds the umbrella",
        query: "Regenschirm",
        expect: { anyOfTopK: top(3, named(/umbrella/i)) },
      },
      {
        name: "Sommerkleidung finds summer clothes and no winter-only clothes",
        query: "Sommerkleidung",
        expect: {
          anyOfTopK: top(3, summerOnly),
          noneOfTopK: top(5, winterOnly),
        },
      },
      {
        name: "Winterjacke finds winter jackets",
        query: "Winterjacke",
        expect: { minInTopK: atLeast(2, 3, winterOnly) },
      },
      {
        name: "Lehrbuch finds textbooks",
        query: "Lehrbuch",
        expect: { minInTopK: atLeast(3, 5, book) },
      },
      {
        name: "Buch über Algorithmen finds the algorithms book first",
        query: "Buch über Algorithmen",
        expect: { anyOfTopK: top(2, named(/algorithms/i)) },
      },
      {
        name: "Trinkflasche finds a bottle",
        query: "Trinkflasche",
        expect: { minInTopK: atLeast(2, 4, bottle) },
      },
      {
        name: "Wasserflasche finds a bottle first",
        query: "Wasserflasche",
        expect: { anyOfTopK: top(3, bottle) },
      },
      {
        name: "Schuhe finds shoes",
        query: "Schuhe",
        expect: {
          minInTopK: atLeast(3, 5, named(/shoes|boots|sneakers/i)),
        },
      },
      {
        name: "Schreibtischlampe (desk lamp) finds the BenQ light bar",
        query: "Schreibtischlampe",
        expect: { anyOfTopK: top(2, named(/screenbar/i)) },
      },
      {
        name: "laptop für die Uni finds laptops",
        query: "laptop für die Uni",
        expect: { minInTopK: atLeast(5, 6, laptop) },
      },
      {
        name: "Taschenrechner finds a calculator",
        query: "Taschenrechner",
        expect: { anyOfTopK: top(3, named(/calculator|ti-84/i)) },
        gap: "no calculator in the top 3; stationery and a probability textbook rank first",
      },
      {
        name: "Tastatur finds a keyboard",
        query: "Tastatur",
        expect: { anyOfTopK: top(10, named(/keyboard/i)) },
        gap: "no keyboard in the top 10; music software and programming books rank first",
      },
      {
        name: "Hose finds trousers",
        query: "Hose",
        expect: {
          anyOfTopK: top(2, named(/pants|trousers|chino|joggers|shorts/i)),
        },
        gap: "ranks 'Slippers House Shoes' first; no trousers in the top 2",
      },
    ],
  },
  {
    title: "negation and opposites",
    why: "Embeddings encode topics, not logic. 'not waterproof' is about waterproofing, so it retrieves waterproof products. This is the most common way a semantic shop search misleads.",
    cases: [
      {
        name: "laptop without Windows ranks a non-Windows laptop first",
        query: "laptop without Windows",
        expect: {
          anyOfTopK: top(
            3,
            allOf(laptop, not(withAttribute("os", /windows/i))),
          ),
        },
        gap: "ranks Windows laptops first; the MacBook (macOS) is outside the top 8 because 'Windows' pulls toward Windows",
      },
      {
        name: "not waterproof does not return waterproof products first",
        query: "not waterproof",
        expect: { noneOfTopK: top(3, taggedAs("waterproof")) },
        gap: "the top 3 are all waterproof-tagged: the negation is ignored",
      },
      {
        name: "summer ranks summer clothes before winter clothes",
        query: "summer",
        expect: {
          anyOfTopK: top(2, summerOnly),
          before: { first: summerOnly, then: winterOnly },
          noneOfTopK: top(5, winterOnly),
        },
      },
      {
        name: "winter ranks winter clothes before summer clothes",
        query: "winter",
        expect: {
          anyOfTopK: top(3, winterOnly),
          before: { first: winterOnly, then: summerOnly },
          noneOfTopK: top(5, summerOnly),
        },
      },
    ],
  },
  {
    title: "numbers and attributes",
    why: "Embeddings blur numbers. The product passage contains '13.4\" FHD+' and '16GB', but the model matches them only as loose text. Exact filters must come from minPrice and maxPrice.",
    cases: [
      {
        name: "13 inch laptop ranks 13-inch laptops first",
        query: "13 inch laptop",
        expect: {
          minInTopK: atLeast(
            2,
            5,
            allOf(laptop, withAttribute("display", /^13/)),
          ),
        },
      },
      {
        name: "laptop with 16GB RAM ranks a product whose text says 16GB first",
        query: "laptop with 16GB RAM",
        expect: { anyOfTopK: top(3, described(/16GB/)) },
      },
      {
        name: "laptop under 1000 euro ranks laptops under 1000 euro first",
        query: "laptop under 1000 euro",
        expect: { allOfTopK: top(2, goodLaptopFor1000Euro) },
        gap: "ignores the price: the first result is the 1,537 euro ThinkPad; the filter maxPrice does this correctly (see the hybrid tests)",
      },
      {
        name: "lightweight laptop ranks light laptops first",
        query: "lightweight laptop",
        expect: {
          anyOfTopK: top(5, withAttribute("weight", /^1\.[0-2]\d*kg$/)),
        },
      },
      {
        name: "lightweight laptop does not offer the 2.4 kg gaming laptop",
        query: "lightweight laptop",
        expect: {
          noneOfTopK: top(7, allOf(laptop, withAttribute("weight", /^2\./))),
        },
        gap: "ranks the 2.4 kg 'Lenovo Legion 5 Gaming Laptop' in the top 7: weights in the passage are not understood as light or heavy",
      },
      {
        name: "laptop for gaming ranks the gaming laptop first",
        query: "laptop for gaming",
        expect: { anyOfTopK: top(2, taggedAs("gaming")) },
      },
    ],
  },
  {
    title: "ambiguous words",
    why: "One word, two products. The model should surface both meanings near the top instead of one arbitrary reading.",
    cases: [
      {
        name: "mouse finds the computer mice and the mouse pad",
        query: "mouse",
        expect: {
          anyOfTopK: top(3, named(/ mouse$/i)),
          minInTopK: atLeast(3, 7, named(/mouse/i)),
        },
      },
      {
        name: "mouse pad finds the mouse pad first",
        query: "mouse pad",
        expect: { anyOfTopK: top(2, named(/mouse pad/i)) },
      },
      {
        name: "notebook finds both paper notebooks and laptops",
        query: "notebook",
        expect: {
          anyOfTopK: [top(3, paperNotebook), top(10, laptop)],
        },
      },
      {
        name: "mug finds the mugs first",
        query: "mug",
        expect: { minInTopK: atLeast(2, 5, mug) },
      },
      {
        name: "cup finds a drinking vessel first",
        query: "cup",
        expect: { anyOfTopK: top(1, anyOf(mug, bottle)) },
        gap: "ranks 'JKU Cap Snapback' and 'JKU Baseball Cap' first because 'cup' and 'cap' look alike; no mug or bottle first",
      },
      {
        name: "charger finds the wireless charger first",
        query: "charger",
        expect: {
          anyOfTopK: [top(2, named(/charger/i)), top(5, named(/power bank/i))],
        },
      },
      {
        name: "case finds phone cases first",
        query: "case",
        expect: { minInTopK: atLeast(2, 3, named(/phone case/i)) },
      },
      {
        name: "python finds programming books",
        query: "python",
        expect: { minInTopK: atLeast(4, 5, book) },
      },
      {
        name: "java finds programming books",
        query: "java",
        expect: { minInTopK: atLeast(4, 5, book) },
      },
      {
        name: "keyboard finds the keyboards, not keychains",
        query: "keyboard",
        expect: { minInTopK: atLeast(2, 5, named(/keyboard/i)) },
      },
      {
        name: "lamp finds a desk lamp, although no product is named 'lamp'",
        query: "lamp",
        expect: { anyOfTopK: top(2, named(/screenbar/i)) },
      },
      {
        name: "USB stick finds a portable storage device",
        query: "USB stick",
        expect: { anyOfTopK: top(5, named(/ssd/i)) },
        gap: "no storage device in the top 10; a power strip, a fan and a hub with 'USB' in the name rank first",
      },
    ],
  },
  {
    title: "brands and entities",
    why: "Brand names are in the passage but carry little meaning for a small multilingual model. A brand query should still find that brand's products.",
    cases: [
      {
        name: "Apple finds Apple products",
        query: "Apple",
        expect: { minInTopK: atLeast(3, 6, fromBrand("Apple")) },
      },
      {
        name: "Lenovo finds Lenovo laptops first",
        query: "Lenovo",
        expect: { minInTopK: atLeast(2, 5, fromBrand("Lenovo")) },
      },
      {
        name: "MacBook finds the MacBook first",
        query: "MacBook",
        expect: { anyOfTopK: top(2, named(/macbook air/i)) },
      },
      {
        name: "Nike shoes finds Nike footwear first",
        query: "Nike shoes",
        expect: {
          anyOfTopK: top(3, allOf(fromBrand("Nike"), footwear)),
          minInTopK: atLeast(3, 5, fromBrand("Nike")),
        },
      },
      {
        name: "JKU finds university merchandise",
        query: "JKU",
        expect: { allOfTopK: top(5, jkuMerch) },
      },
      {
        name: "Linz finds university merchandise in the top five",
        query: "Linz",
        expect: { anyOfTopK: top(5, jkuMerch) },
      },
      {
        name: "beanie finds the beanies first",
        query: "beanie",
        expect: { minInTopK: atLeast(2, 5, named(/beanie/i)) },
      },
    ],
  },
  {
    title: "intent and use cases",
    why: "People describe a goal. The model has to bridge from the goal to a product the description never names.",
    cases: [
      {
        name: "gift for a graduate finds graduation merchandise",
        query: "gift for a graduate",
        expect: { anyOfTopK: top(3, named(/graduation/i)) },
      },
      {
        name: "something to take notes in lectures finds notebooks or notes",
        query: "something to take notes in lectures",
        expect: {
          anyOfTopK: top(
            3,
            anyOf(paperNotebook, named(/sticky notes|post-it/i)),
          ),
        },
      },
      {
        name: "study for algorithms exam finds the algorithms book first",
        query: "study for algorithms exam",
        expect: { anyOfTopK: top(2, named(/algorithms/i)) },
      },
      {
        name: "exam preparation finds books",
        query: "exam preparation",
        expect: { minInTopK: atLeast(3, 6, book) },
      },
      {
        name: "keep my coffee hot finds a mug",
        query: "keep my coffee hot",
        expect: { anyOfTopK: top(3, mug) },
      },
      {
        name: "keep my coffee hot does not offer clothes",
        query: "keep my coffee hot",
        expect: { noneOfTopK: top(4, clothing) },
        gap: "ranks 'Thermal Long Sleeve Base Layer' in the top 4, next to the mugs",
      },
      {
        name: "setup for working from home finds office electronics",
        query: "setup for working from home",
        expect: {
          minInTopK: atLeast(
            3,
            5,
            named(/webcam|dock|headset|monitor|microphone/i),
          ),
        },
      },
      {
        name: "learn machine learning finds the machine learning book first",
        query: "learn machine learning",
        expect: { anyOfTopK: top(2, named(/machine learning/i)) },
      },
      {
        name: "sun protection finds the sun hat first",
        query: "sun protection",
        expect: { anyOfTopK: top(2, named(/sun hat/i)) },
      },
      {
        name: "ergonomic finds ergonomic products",
        query: "ergonomic",
        expect: { minInTopK: atLeast(3, 4, taggedAs("ergonomic")) },
      },
      {
        name: "eco-friendly finds an eco-friendly product first",
        query: "eco-friendly",
        expect: { anyOfTopK: top(2, taggedAs("eco-friendly")) },
      },
    ],
  },
  {
    title: "plural and singular",
    why: "'backpacks' and 'jackets' never appear in the catalog text. The model must treat the plural like the singular.",
    cases: [
      {
        name: "backpacks finds backpacks",
        query: "backpacks",
        expect: { minInTopK: atLeast(4, 5, backpack) },
      },
      {
        name: "laptops finds laptops",
        query: "laptops",
        expect: { minInTopK: atLeast(4, 5, laptop) },
      },
      {
        name: "jackets finds jackets",
        query: "jackets",
        expect: { minInTopK: atLeast(4, 5, named(/jacket/i)) },
      },
      {
        name: "book finds textbooks",
        query: "book",
        expect: { minInTopK: atLeast(4, 5, book) },
      },
    ],
  },
  {
    title: "colour, size and gender",
    why: "Shoppers add attributes to the noun. Colour is in the embedded attributes. The catalog has no gender field, so for gendered queries only the noun can be asserted.",
    cases: [
      {
        name: "black backpack ranks black backpacks first",
        query: "black backpack",
        expect: {
          minInTopK: atLeast(
            3,
            5,
            allOf(backpack, withAttribute("color", /black/i)),
          ),
        },
      },
      {
        name: "navy hoodie ranks navy hoodies first",
        query: "navy hoodie",
        expect: {
          minInTopK: atLeast(
            2,
            4,
            allOf(named(/hoodie/i), withAttribute("color", /navy/i)),
          ),
        },
      },
      {
        name: "women's jacket finds jackets",
        query: "women's jacket",
        expect: { minInTopK: atLeast(4, 5, named(/jacket/i)) },
      },
      {
        name: "men's hoodie finds hoodies",
        query: "men's hoodie",
        expect: { minInTopK: atLeast(4, 5, named(/hoodie/i)) },
      },
    ],
  },
  {
    title: "superlatives and price judgments",
    why: "'best', 'most expensive' and 'premium' are judgments over price or rating. An embedding sees only the words, so it cannot sort by them.",
    cases: [
      {
        name: "best laptop finds laptops",
        query: "best laptop",
        expect: { minInTopK: atLeast(4, 5, laptop) },
      },
      {
        name: "most expensive laptop ranks a laptop over 1,400 euro first",
        query: "most expensive laptop",
        expect: {
          anyOfTopK: top(
            1,
            allOf(laptop, (p) => p.minPrice >= 140_000),
          ),
        },
        gap: "ignores the price: the first result is a laptop under 1,000 euro",
      },
      {
        name: "premium headphones finds headphones in the top two",
        query: "premium headphones",
        expect: { anyOfTopK: top(2, headphones) },
      },
      {
        name: "premium headphones returns only electronics in the top four",
        query: "premium headphones",
        expect: { allOfTopK: top(4, inCategory("Electronics & Gadgets")) },
        gap: "the word 'premium' pulls in premium-tagged music software next to the headphones",
      },
    ],
  },
  {
    title: "other languages, transliteration and mixed queries",
    why: "Students also type ASCII spellings of umlauts, French, Spanish or a mix of German and English.",
    cases: [
      {
        // Hiking boots and the headset are nearly tied for first place ('oe' is
        // not read as 'ö'), so the order between them changes with the CPU.
        name: "Kopfhoerer (ASCII umlaut) finds headphones in the top three",
        query: "Kopfhoerer",
        expect: { anyOfTopK: top(3, headphones) },
      },
      {
        name: "sac à dos (French) finds a backpack in the top three",
        query: "sac à dos",
        expect: { anyOfTopK: top(3, backpack) },
        gap: "ranks a book-style case and down vests first; the first backpack is outside the top 3",
      },
      {
        name: "zapatillas (Spanish) finds shoes in the top two",
        query: "zapatillas",
        expect: { anyOfTopK: top(2, footwear) },
        gap: "ranks a fleece jacket and joggers first; shoes are outside the top 2",
      },
      {
        name: "Rucksack for laptop (mixed) finds a backpack in the top three",
        query: "Rucksack for laptop",
        expect: { anyOfTopK: top(3, backpack) },
      },
    ],
  },
  {
    title: "long natural-language sentences",
    why: "Chat-style queries carry many words that do not describe a product. The intent has to survive the noise.",
    cases: [
      {
        name: "keeping feet dry while hiking finds hiking footwear in the top three",
        query: "I need something to keep my feet dry while hiking in the rain",
        expect: { anyOfTopK: top(3, named(/hiking boots|trail running/i)) },
      },
      {
        name: "keeping feet dry while hiking ranks footwear first",
        query: "I need something to keep my feet dry while hiking in the rain",
        expect: { anyOfTopK: top(1, footwear) },
        gap: "ranks the rain jacket first: 'rain' outweighs 'feet'",
      },
      {
        name: "a warm jacket for January in Linz finds winter jackets",
        query:
          "I am looking for a warm jacket that I can wear in Linz in January when it snows",
        expect: { minInTopK: atLeast(2, 3, winterOnly) },
      },
      {
        name: "a gift for a computer science student finds books or software",
        query:
          "a gift for my sister who just started studying computer science",
        expect: {
          allOfTopK: top(
            5,
            anyOf(stationery, inCategory("Software & Subscriptions")),
          ),
        },
      },
    ],
  },
  {
    title: "tag and attribute regression",
    why: "Tags and attributes are part of the embedded passage. A query for one must find the products that carry it.",
    cases: [
      {
        name: "waterproof finds waterproof-tagged products",
        query: "waterproof",
        expect: { minInTopK: atLeast(6, 8, taggedAs("waterproof")) },
      },
      {
        name: "waterproof jacket finds the rain jacket first",
        query: "waterproof jacket",
        expect: { anyOfTopK: top(2, named(/rain jacket/i)) },
      },
      {
        name: "wireless finds wireless-tagged products",
        query: "wireless",
        expect: { minInTopK: atLeast(3, 5, taggedAs("wireless")) },
      },
    ],
  },
];
