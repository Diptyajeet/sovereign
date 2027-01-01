// name | portion | kcal | protein | carbs | fat  (typical values per listed portion)
const TABLE = `
Apple|1 medium|95|0.5|25|0.3
Banana|1 medium|105|1.3|27|0.4
Orange|1 medium|62|1.2|15|0.2
Mango|1 cup|99|1.4|25|0.6
Grapes|1 cup|104|1.1|27|0.2
Watermelon|1 cup|46|0.9|12|0.2
Strawberries|1 cup|49|1|12|0.5
Avocado|half|160|2|9|15
Boiled egg|1 large|78|6.3|0.6|5.3
Fried egg|1 large|90|6.3|0.4|7
Omelette|2 eggs|190|13|1.5|14
Oatmeal, cooked|1 cup|158|6|27|3.2
Muesli with milk|1 bowl|290|11|48|6
White toast|1 slice|75|2.5|14|1
Whole wheat toast|1 slice|80|4|14|1.1
Butter|1 tbsp|102|0.1|0|11.5
Peanut butter|1 tbsp|95|3.5|3.5|8
Pancakes|2 medium|350|9|44|15
Idli|2 pieces|120|4|24|0.6
Plain dosa|1 medium|165|4|28|4
Masala dosa|1 medium|330|7|49|12
Poha|1 cup|250|5|44|6
Upma|1 cup|250|6|38|8
Aloo paratha|1 medium|290|6|40|12
Roti / chapati|1 medium|110|3.5|20|2
Naan|1 piece|260|9|45|5
White rice, cooked|1 cup|205|4.3|45|0.4
Brown rice, cooked|1 cup|216|5|45|1.8
Dal, cooked|1 cup|200|12|30|4
Sambar|1 cup|140|6|20|4
Rajma|1 cup|230|13|36|4
Chole|1 cup|270|12|40|7
Paneer butter masala|1 cup|400|16|14|32
Palak paneer|1 cup|290|15|11|21
Paneer|100 g|300|19|4|23
Chicken curry|1 cup|300|27|9|17
Butter chicken|1 cup|430|29|14|29
Chicken biryani|1 plate|520|28|62|18
Vegetable biryani|1 plate|420|10|68|12
Vegetable curry|1 cup|180|5|20|9
Vada pav|1 piece|300|7|42|12
Pav bhaji|1 plate|400|10|56|15
Samosa|1 piece|260|4|28|15
Chicken breast, grilled|100 g|165|31|0|3.6
Chicken thigh, roasted|100 g|210|26|0|11
Turkey slices|100 g|105|17|4|2
Beef steak|100 g|250|26|0|16
Salmon, cooked|100 g|206|22|0|12
Tuna, canned in water|100 g|116|26|0|0.8
White fish, grilled|100 g|110|23|0|2
Prawns, cooked|100 g|99|24|0.2|0.3
Tofu, firm|100 g|144|17|3|9
Greek yogurt, plain|170 g|100|17|6|0.7
Curd / plain yogurt|1 cup|150|8.5|11|8
Milk, whole|1 cup|149|8|12|8
Milk, skimmed|1 cup|83|8|12|0.2
Cheddar cheese|1 slice (28 g)|113|7|0.4|9
Whey protein|1 scoop|120|24|3|1.5
Almonds|28 g|164|6|6|14
Mixed nuts|28 g|172|5|7|15
Protein bar|1 bar|210|20|22|7
Pasta with tomato sauce|1 plate|380|13|70|6
Pasta with cream sauce|1 plate|560|17|66|25
Noodles, stir-fried|1 plate|450|12|60|18
Fried rice|1 plate|480|11|70|17
Pizza|1 slice|285|12|36|10
Cheeseburger|1 burger|520|28|40|28
French fries|1 medium|365|4|48|17
Chicken wrap|1 wrap|430|27|42|17
Club sandwich|1 sandwich|480|28|40|23
Sushi roll|8 pieces|300|9|50|7
Tacos|2 pieces|380|20|36|18
Caesar salad|1 bowl|360|12|14|29
Garden salad|1 bowl|60|2|12|0.5
Olive oil|1 tbsp|119|0|0|13.5
Mashed potatoes|1 cup|237|4|35|9
Baked potato|1 medium|161|4.3|37|0.2
Sweet potato|1 medium|103|2.3|24|0.2
Broccoli, steamed|1 cup|55|3.7|11|0.6
Vegetable soup|1 bowl|120|4|20|3
Hummus|2 tbsp|70|2|6|5
Black coffee|1 cup|2|0.3|0|0
Latte|1 medium|190|12|18|7
Tea with milk and sugar|1 cup|60|1.5|9|1.8
Cola|330 ml|139|0|35|0
Orange juice|1 cup|112|1.7|26|0.5
Fruit smoothie|1 glass|220|5|46|2
Beer|330 ml|140|1.2|11|0
Red wine|150 ml|125|0.1|4|0
Dark chocolate|28 g|170|2.2|13|12
Ice cream|1 cup|273|4.6|31|15
Chocolate cookie|1 cookie|150|1.5|20|7
Gulab jamun|1 piece|150|2|24|5
Potato chips|28 g|152|2|15|10
Popcorn|3 cups|93|3|19|1
`;
// Indian dishes: name | portion | kcal | protein | carbs | fat | other names | source
// Values come from the Indian Nutrient Databank (INDB): Vijayakumar et al., Current Developments in Nutrition, 2024,
// https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-. The code after INDB names the recipe there.
// A katori is taken as 150 g, using the databank's values per 100 g. Pieces use the databank's own weights.
// Deep-fried foods such as luchi are left out, because the databank counts all of the frying oil as eaten.
const INDIAN = `
Sweet lassi|1 glass (250 ml)|89|3.2|16|1.7||INDB ASC021
Salted lassi / chaas|1 glass (250 ml)|47|3.4|4.6|1.8|ghol buttermilk|INDB ASC022
Aam panna|1 glass (250 ml)|90|0.4|23|0.1|aam pora shorbot raw mango drink|INDB ASC005
Sattu drink|1 glass (250 ml)|58|1.4|13|0.3|chhatu sattu sharbat|INDB OSR002
Daliya with milk|1 katori (150 g)|122|4|13|6.1|broken wheat porridge|INDB ASC047
Egg bhurji|1 egg (70 g)|109|7.2|0.9|8.5|dim bhurji scrambled egg|INDB ASC059
Plain paratha|1 paratha (56 g)|167|2.8|17|9.4|porota|INDB ASC097
Mooli paratha|1 paratha (100 g)|184|3.3|21|9.5|radish porota|INDB ASC099
Gobi paratha|1 paratha (102 g)|182|3.8|19|9.7|cauliflower fulkopi porota|INDB ASC100
Paneer paratha|1 paratha (85 g)|224|6.8|21|12||INDB ASC105
Methi paratha|1 paratha (91 g)|135|3.9|20|4|fenugreek|INDB BFP110
Methi thepla|1 thepla (36 g)|125|3.2|15|5.7||INDB OSR104
Palak roti|1 roti (43 g)|64|3.1|11|0.6|spinach paushtik|INDB ASC472
Khakhra|1 khakhra (76 g)|136|3.6|21|4||INDB OSR102
Pesarattu (moong dosa)|1 dosa (27 g)|77|3.3|8.6|3.1||INDB OSR103
Jowar dosa|1 dosa (33 g)|97|2.8|13|3.4|sorghum|INDB OSR151
Vegetable uttapam|1 uttapam (68 g)|174|4.2|25|6.1||INDB BFP152
Besan chilla|1 chilla (52 g)|71|4.1|11|1.5|cheela|INDB OSR100
Vegetable poha|1 katori (150 g)|271|7.3|32|12|chirer polao chire|INDB BFP045
Vegetable vermicelli|1 plate (200 g)|224|5.9|38|5|semiya upma jave|INDB OSR101
Sabudana khichdi|1 katori (150 g)|281|4.1|34|15|sago sabu|INDB OSR099
Khichdi, plain|1 bowl (250 g)|143|4.3|25|2.5|khichuri|INDB BFP144
Quinoa khichdi|1 bowl (250 g)|160|7.9|22|4||INDB OSR107
Plain pulao|1 katori (150 g)|210|3.5|33|6.9|polao|INDB ASC114
Peas pulao|1 katori (150 g)|163|5.8|28|2.9|matar polao motorshuti|INDB BFP136
Lemon rice|1 katori (150 g)|264|6.4|32|12||INDB ASC124
Curd rice|1 katori (150 g)|294|8.6|49|6.5|doi bhat|INDB ASC126
Mutton biryani|1 plate (208 g)|397|15|47|16||INDB ASC122
Moong dal|1 katori (150 g)|75|4|8.9|2.5|mug dal|INDB ASC151
Masoor dal, whole|1 katori (150 g)|81|3.4|8.1|3.8|musur dal|INDB ASC157
Chana dal|1 katori (150 g)|150|6.2|15|6.9|cholar dal|INDB OSR142
Chana dal with lauki|1 katori (150 g)|110|4.2|11|5.4|lau diye cholar dal|INDB ASC153
Arhar dal with palak|1 katori (150 g)|79|3.1|7.1|4.1|toor dal spinach|INDB BFP172
Kulthi dal|1 katori (150 g)|83|4.4|12|1.7|horse gram|INDB OSR143
Panchmel dal|1 katori (150 g)|167|6.9|16|8|mixed dal|INDB OSR144
Dal makhani|1 katori (150 g)|111|5|12|4.6||INDB OSR139
Dalma|1 katori (150 g)|178|7.4|23|6.9||INDB OSR141
Dal dhokli|1 katori (150 g)|103|4.4|13|3.7||INDB OSR145
Rasam|1 katori (150 g)|40|1.7|5.1|1.3||INDB BFP176
Kala chana curry|1 katori (150 g)|211|8.5|21|9.9|black gram chola|INDB ASC161
Soyabean curry|1 katori (150 g)|245|16|10|15||INDB ASC164
Soya chunks korma|1 katori (150 g)|197|5.8|12|14|nutri|INDB BFP204
Aloo gobi|1 katori (150 g)|159|2.8|9|12|alu fulkopi|INDB ASC171
Cabbage and peas sabzi|1 katori (150 g)|96|4.9|9.4|4|bandhakopir torkari pattagobhi|INDB ASC173
Baingan bharta|1 katori (150 g)|98|2.1|6.6|6.7|begun bhorta pora brinjal|INDB ASC177
Dry aloo sabzi|1 katori (150 g)|155|2.4|22|6.3|alu|INDB ASC178
Aloo curry|1 katori (150 g)|134|2.3|16|6.7|alur dom torkari|INDB BFP239
Aloo matar|1 katori (150 g)|151|5.2|15|7.7|alu motorshuti|INDB ASC190
Palak aloo|1 katori (150 g)|86|2.4|8.9|4.2|palong shaak|INDB BFP257
Bhindi sabzi|1 katori (150 g)|166|2.7|6.8|14|dharosh bhaja okra|INDB BFP269
Matar paneer|1 katori (150 g)|202|9.9|14|12||INDB ASC191
Egg curry|1 katori (150 g)|176|8.1|6.1|13|dimer jhol dim anda|INDB BFP240
Bengali fish curry|1 katori (150 g)|164|11|6.6|11|machher jhol macher jhol maach|INDB BFP223
Rohu fish curry|1 katori (150 g)|167|13|5.7|10|rui macher kalia maach machli|INDB ASC246
Fish in coconut milk|1 katori (150 g)|129|13|4.1|6.6|maach|INDB BFP229
Prawn curry with coconut|1 katori (150 g)|164|13|4.7|10|chingri malai jhinga|INDB BFP230
Hariyali fish tikka|100 g|150|14|2.2|9.4|maach|INDB OSR064
Mutton korma|1 katori (150 g)|173|11|3.8|13|mangsho|INDB BFP194
Rogan josh|1 katori (150 g)|209|14|7.4|14|mutton mangsho|INDB ASC227
Chicken korma|1 katori (150 g)|222|15|8.1|15|murgi|INDB BFP222
Tandoori fish|100 g|96|11|2.4|4.6|maach|INDB ASC252
Afghani chicken|100 g|152|16|1.9|9.1|murgi|INDB OSR062
Lemon chicken|100 g|170|20|0.6|9.7|murgi|INDB OSR067
Cucumber raita|1 katori (150 g)|89|6.1|9.5|3.1|shosha doi|INDB ASC273
Onion raita|1 katori (150 g)|107|7.3|12|3.6||INDB OSR090
Pumpkin raita|1 katori (150 g)|83|5.6|9|2.8|kumro|INDB BFP318
Sprouted moong salad|1 katori (150 g)|57|3.4|8.2|1.1||INDB ASC259
Sprouted moong chaat|1 katori (150 g)|49|2|9|0.5||INDB ASC170
Rava dhokla|100 g|195|5.4|31|5.2|suji|INDB OSR115
Coconut chutney|1 tbsp (25 g)|66|0.9|2.1|6.2|narkel|INDB ASC386
Coriander chutney|1 tbsp (19 g)|8|0.3|1.6|0.1|dhonepata green|INDB BFP444
Rice kheer|1 katori (150 g)|113|3.4|15|4.5|payesh payasam|INDB ASC282
Seviyan kheer|1 katori (150 g)|180|5|24|7.5|semai simai payesh vermicelli|INDB ASC285
Gajar halwa|1 katori (150 g)|259|4.7|28|15|carrot|INDB ASC295
Suji halwa|1 katori (150 g)|338|3.2|37|20|sooji mohan bhog|INDB ASC293
Chhena poda|1 slice (74 g)|255|10|25|13||INDB OSR022
Til ladoo|1 ladoo (28 g)|111|3|12|5.5|tiler naru sesame|INDB ASC344
Besan ladoo|1 ladoo (35 g)|167|3.1|22|8|laddu|INDB ASC343
Peanut chikki|1 piece (25 g)|80|1.7|12|2.8|badam|INDB ASC382
`;
export const FOODS = (TABLE.trimEnd() + INDIAN.trimEnd()).trim().split('\n').map((l) => {
  const [name, portion, kcal, protein, carbs, fat, also = '', from = ''] = l.split('|');
  return { name, portion, kcal: +kcal, protein: +protein, carbs: +carbs, fat: +fat, also, from };
});

export function searchFoods(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return FOODS.filter((f) => words.every((w) => `${f.name} ${f.also}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(words[0])) - Number(a.name.toLowerCase().startsWith(words[0])))
    .slice(0, 12);
}
