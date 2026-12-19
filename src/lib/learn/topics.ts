export const topics = [
	{
		slug: 'good-nights',
		question: 'Why are some nights better for stargazing?',
		answer: 'Cloud, moonlight, haze and city lights each take away some of the stars.'
	},
	{
		slug: 'without-a-telescope',
		question: 'What can I see without a telescope?',
		answer: 'More than most people expect, including five planets.'
	},
	{
		slug: 'moon-phases',
		question: 'Why does the Moon change shape?',
		answer: 'It does not. We see more or less of its sunlit half.'
	},
	{
		slug: 'meteor-showers',
		question: 'What is a meteor shower?',
		answer: 'Earth passing through a trail of dust in space.'
	},
	{
		slug: 'milky-way',
		question: 'What is the Milky Way?',
		answer: 'Our own galaxy, seen from the inside.'
	}
] as const;
export type Slug = (typeof topics)[number]['slug'];
