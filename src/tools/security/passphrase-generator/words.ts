import { code } from '@/lib/strings';

/*
 * The word list for passphrases: written for this tool, not taken from another
 * list. Common, concrete English words of three to nine lowercase letters,
 * each once, so every word adds the same amount of entropy. The tests hold the
 * list to those rules.
 */
const LIST = code`
abroad absorb academy accent acid acorn acorns acre action active actor adapt admire adobe
adult advice aerial aerobic affair afford agency agenda agent agile aim airfield airline
airport airship aisle alarm album alcove alfalfa algae alias alley alloy almanac almond
alpaca alpha alpine altitude amazon amber ambient amble amount ample amulet anagram anchor
angel angle ankle annex annual answer antique antler anvil apex apology appetite apple
apricot apron arbor arcade arcadia arch archer archive arctic ardent arena argue armada
armchair armor aroma arrival arrow artist ascent ash aspect aspen asset astral athlete
atlas atom attic attire auburn auction audio august aunt autumn avatar avenue aviator
avocado award awning axle backpack bacon badge badger bagel bagpipe baker bakery balance
balcony ballad ballet balloon bamboo banana bandana bandit banjo banner banquet baritone
barley barn barnacle baroque barrel bartender basalt basil basin basket batch baton bay
bazaar beach beacon beagle beam bean bear beard beaver bed bedrock beech beehive beetle
begin begonia bell belt bench beret berry beryl bias bicycle billow binder bingo biology
birch bird biscuit bison blanket blaze blend blender blimp blink blizzard blossom blouse
blue blueprint blush boat bobcat bobsled body boiler bolt bonfire bonnet bonsai bookcase
bookmark boomerang boot border bottle boulder bounce bouquet bowl bowtie box boxcar
bracket braid brain bramble branch brass brave bread breakfast breeze brick bridge brief
brigade bright brim brine brisk broad broccoli bronze brook broom brother brown brownie
brush bubble bucket buckle budget buffalo bugle builder bulb bulldog bumper bundle bunny
burlap burrito burrow bus bush butane butter button buttress buzz cabaret cabbage cabin
cable caboose cactus cadence cadet cafe cake calcium calendar calico calm camel camellia
camera camp campfire canal canary candle candy cannoli canoe canopy canteen canvas canyon
cape capital capsule captain carafe caramel caravan carbon cardigan cargo carnival
carousel carpet carrot cart carton cascade cashew castle catalog catfish cauldron cavern
cayenne cedar celery cellar cello celsius cement census ceramic cereal chalk chamber
chamois channel chapel chapter charm chart chase chateau checker cheddar cheek cheese
cheetah cherry chess chest chestnut chicken chili chime chimney chin chipmunk chisel choir
chorus chowder cider cilantro cinema cinnamon circle circus citadel citizen citrus city
civic clam clarinet clarity clay clever cliff climate climb clinic clipper cloak clock
closet cloud clover clown cluster coach coast cobalt cobbler cobweb cockpit cocoa coconut
coffee coin collar collie colony column comedy comet comfort comic compass compost concert
condo condor conifer contour copper coral corduroy cork corn corner cornet corridor cosmos
costume cottage cotton couch cougar country courage cousin cove cowbell cowboy coyote crab
cradle craft crane crater crayon cream credit creek crescent crew cricket crimson crisp
crocus croquet crouton crown cruise crumpet crystal cube cuckoo cuisine cup cupboard
cupcake curfew curious current curtain curve cushion custard custom cycle cymbal cypress
dahlia dairy daisy dance dancer dandelion dashboard dawn daylight decade decimal decoy
deer degree delight delta denim deposit depot derby desert design desk dessert detail
detour dew diagram dial diamond diary diesel dinner diploma dipper direct disco dish
distant divide doctor dolphin domain domino donkey door doorbell doughnut dove downtown
dragon dragonfly drama drawer dream dress drift drill drink drizzle drum duck dugout
dumpling dune dusk dust dynamite dynamo eagle early earring earth easel east easter echo
eclipse edge editor eel effort egg eggplant elastic elbow elder elegant elephant elevator
elixir elk elm embassy ember emblem emerald empire empty enamel encore endive engine envoy
epoch equal equator era erosion errand escape espresso essay estate ethics evening
evergreen exact exam exhibit exit expert expo fabric facet factor fairway falafel falcon
fame family fancy fanfare farmer fashion faucet feast feather fedora fence fennel fern
ferry festival fiber fiddle field fiesta fig figure filament filter final finch finger fir
fire fireside fish fjord flag flame flamingo flannel flapjack flask flavor fleet flint
flock flora flotilla flour flower flute focus fog folder folk fondue footpath forecast
forest forge fork formula fort fortress fossil fountain fox foxglove fragrance frame
freckle free freeway fresh fridge friend frigate frisbee fritter frog frontier frost fruit
fuchsia fudge fungus funnel furnace future gadget galaxy galleon gallery gallon garage
garden gardener gargoyle garlic garnet gate gateway gather gauge gazebo gazelle gecko
gelato gem gemstone general gentle geology gerbil geyser ginger ginseng giraffe gizmo
glacier glad gladiator glass glider glimmer glitter globe glove glow goat goblet gold golf
gondola goose gorge gorilla gospel gourmet gown grain granite granola grape graph grass
gravel gravy great green grid griddle grill grizzly grocery grove guard guava guest guide
guitar gull gumdrop gutter gym habit hacienda haddock hairpin halibut hall hamlet hammer
hammock hamster hand handbag handle harbor harmony harp harpoon harvest hat hatchet hawk
haystack hazel headland heart hearth heather hedge hedgehog heirloom helium helmet hemlock
hen herb hermit heron highway hiker hill hilltop hinge hippo history hobby hockey holiday
hollow homestead honey honeybee hood hook hopscotch horizon horn hornet horse hostel hotel
hound hourglass house humble hummus hunter hurdle hut hydrant hymn ice iceberg icicle icon
idea igloo iguana image inch index ink inkwell inlet inn insect insignia iris ironwork
island isotope ivory ivy jackal jacket jaguar jalopy jam jar jasmine javelin jeans jelly
jellybean jersey jet jetty jewel jigsaw jockey jogger journal journey judge juice jukebox
jumbo junction jungle juniper jury kale kangaroo karate kayak keepsake kelp kernel kettle
key keyboard keystone kidney kilowatt kimono kind king kingdom kiosk kitchen kite kitten
kiwi knapsack knee knight knot knuckle koala label lace lacrosse ladder ladle ladybug
lagoon lake lamb lambda lamp landmark lantern lanyard laptop larch lark lasagna laser
latch lattice laurel lava lavender lawn lawyer layer leaf ledge lemon lemonade lens lentil
leopard letter lettuce level lever library lilac lily lilypad lime limerick limestone
linen linguine lion liquid list lizard llama lobby lobster locker locket locust lodge loft
logbook logic lollipop longboat loom lotus lounge lucky lullaby lumber lunar lunch lute
lynx lyric macaroni macaw machine mackerel madrigal magenta magnet magpie mahogany mailbox
maize mammal mammoth mandolin mango manor mansion mantis maple marble march margin
marigold marimba marina market marmot marsh mascot mask matrix mayor meadow meatball
mechanic medal megaphone melody melon member memory mentor menu meringue merit meteor
method metro metronome microbe middle midnight mile milestone milk mill mineral minnow
minstrel mint minute mirror mist mistral mitten mixer moat moccasin model modest molasses
monitor monkey monsoon month moonbeam moorland moose morning mortar mosaic mosquito moss
motel moth motor mound mountain mouse mudslide muffin mulberry mule mural museum mushroom
music mustang mustard myth nacho napkin narrow nation native nature nautilus navy nebula
necktie nectar needle neon nest net newt nickel night nightjar nimbus noble noodle noodles
normal north notch notice nougat novel nugget number nurse nutmeg nylon oak oar oasis oat
oatmeal observer obsidian ocean octave octopus odyssey office okra olive omelet omnibus
onion opal opera optic orange orbit orbiter orchard orchid oregano organ origami origin
osprey ostrich otter outfit outpost oval oven overcoat owl oxbow oxygen oyster packet
paddle paddock page pagoda paint palace palette palm pamphlet pancake panda panel panther
pantry papaya paper paprika parade parasol parcel parchment parka parlor parrot parsley
party passport pasta pastry patch path pathway patio pause pavilion peach peacock peak
peanut peapod pear pebble pebbles pecan pedal pegasus pelican pencil pendant penguin penny
pepper pepperoni perch periscope permit person petal petunia pheasant piano pickle picnic
pier pigeon pilgrim pillow pilot pine pinecone pinwheel pioneer pipe pirate pistachio
pitch pixel pizza placard planet plank plaster plate plateau platypus plaza plenty plum
plumber plume pocket poem poet polar polka pomelo pond pony popcorn poplar poppy porch
porridge port portal post postcard potato potluck pottery pouch powder prairie pretzel
primrose prism prize profit propane prose proud pudding puffin pulley pullover pulse
pumpkin puppet puppy purple puzzle pyramid python quahog quail quarter quartz quasar queen
quest quiche quick quiet quill quilt quiver quokka quota rabbit raccoon racket radar
radiant radio radish raft ragtime railway rain rainbow raisin rake rambler ramp rampart
ranch range rapid rapids raspberry raven ravioli razor reader recipe record redwood reed
reef region reindeer relay relic relish remote reptile rescue result retina rhubarb rhythm
ribbon rice ricotta riddle ridge ring ripple river riverbed road roadster robin robot
rocket rodeo roof rookie room rooster root rope rose rosemary rotor rotunda round route
rover rowboat royal rubber ruby rucksack rudder rug ruler rumble runner runway rust
rutabaga saddle safari saffron saga sage sail sailboat salad salmon salsa salt samba
sample sand sandal sandbox sapphire sardine sashimi satchel satin sauce saucer sausage
savanna saxophone scale scallop scarecrow scarf scene scepter school schooner scissors
scooter scorpion scout screen script sculpt seagull seahorse season seat seaweed second
seed sensor sequoia series sesame shadow shamrock shark shelf shell shelter sherbet
sheriff shield ship shirt shoelace shore shortcut shovel shrimp shrub sidewalk signal silk
silo silver simple siren sister sketch skill skillet sky skylark skyline slate sled sleeve
slide slingshot slope smile smoke snack snail snapshot snorkel snow snowflake soap soccer
sock sofa soil solar soldier solstice sombrero sonnet sound soup south souvenir spade
spaghetti spark sparkler sparrow spatula speedboat sphinx spice spider spinach spinnaker
spiral splash sponge spool spoon spring sprout spruce square squash squid squirrel stable
stadium stage stair stallion stamp star starfish statue steam steel steeple stem step stew
stick stingray stirrup stone stoneware stool storm story stove straw stream street string
strudel studio sugar suit summer summit sun sunbeam sundae sunflower sunset supper surf
surfboard swallow swan sweater swift sword swordfish symbol syrup tabasco table tablet
tackle taco tadpole tail talent tamarind tandem tangerine tango tank tape tapestry tapioca
target tartan tavern taxi tea teacher teacup teapot teaspoon telegraph temple tempo tennis
tent termite terrace textbook theater thermos thicket thimble thistle thread throne
thunder thyme tiara ticket tide tiger timber timpani tinsel toast toboggan toffee tomato
tongue tool toolbox topaz topsoil torch tornado tortilla tortoise toucan towel tower town
towpath toy tractor trail train tram travel tray treaty tree treetop trellis trench tribe
tricycle trolley trombone trophy trout truck truffle trumpet trunk tsunami tugboat tulip
tuna tundra tunnel turban turbine turkey turnip turquoise turtle tutor tuxedo tweed twig
twin typhoon ukulele umbrella uncle undertow unicorn union unit universe upland upper
urban useful utmost vacuum valentine valley valve vanilla vapor vaquero vase vault velcro
velvet vendor venture veranda verse vessel vest veteran viaduct video village vine vinegar
vineyard viola violet violin visit visor vista vital vivid voice volcano volume vortex
voyage vulture wafer waffle wagon waiter walkway walnut walrus wander wardrobe warm
warthog wasabi wasp watchman water waterfall wave wax weasel weather weaver wedge wetland
wheat wheel whirlpool whisk whistle white wick widget wigwam wildcat willow windmill
window wingspan winter wire wisdom wisteria wizard wolf wombat wonder wood woodland wool
word worker workshop world wreath wren wrist writer xylophone yacht yak yard yardstick
yarn year yearbook yellow yeoman yodel yogurt yolk young zebra zenith zeppelin zero zigzag
zinc zipper zone zoo zucchini
`;

export const WORDS: readonly string[] = LIST.trim().split(/\s+/);
