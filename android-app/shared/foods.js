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
export const FOODS = TABLE.trim().split('\n').map((l) => {
  const [name, portion, kcal, protein, carbs, fat] = l.split('|');
  return { name, portion, kcal: +kcal, protein: +protein, carbs: +carbs, fat: +fat };
});

export function searchFoods(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return FOODS.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(words[0])) - Number(a.name.toLowerCase().startsWith(words[0])))
    .slice(0, 12);
}
