# Decision log

Why the map looks and works like this. Also useful as teaching material for a design-thinking class.

## The person and the problem
- **First user:** an older person who has to go out on a hot day.
- **Second user:** everybody else who walks in the city: to the shops, the park, the university, the gym, a friend, or just for a walk or a run. Often to several places in one trip.
- **The walk that started it:** ul. Wojska Polskiego, a long way without trees or buildings that give shade. The model agrees for the open part at the junction with Niestachowska: in late June, its pavements are in the sun for 92% of the time between 12:00 and 15:00. For all pavements with this street name it is 79%; the eastern part has more shade (62-71%).
- **The hard question:** "I know my routes. Why would I use this?" Answer: you know the route, but not the shade. Shade moves. On Wierzbięcice at 15:00 in late June the west pavement is 28% in the sun and the east pavement 85%.

## Decisions
| # | Decision | Why | What was not chosen |
|---|---|---|---|
| 1 | The user sets the extra time (0, 2, 5, 10 min); 2 is the default | Zaki: 10 minutes is too long in the heat, "maybe 2 minutes is max, or 5" | One fixed "shadiest route" |
| 2 | Show minutes in the sun, not degrees | Everybody understands minutes; how hot it feels needs weather data the page does not have | Heat index, colour scale in °C |
| 3 | Always show the shortest walk next to the shady one | The user can judge if the detour is worth it | Only one route |
| 4 | "When should I go?" chart | Leaving later often helps more than another route; useful for people who know their way | Routes only |
| 5 | Slow pace, avoid steps, benches | Older people need them; younger people can ignore them | A separate "senior mode" |
| 6 | New shade calculation every 30 minutes | The research had 3 time windows; a walk needs the right half hour | Morning / midday / afternoon |
| 7 | Shade on the walking line (2 m each side), not in a 20 m zone | The paper showed that trees near a path do not always shade the path | Values from the paper's zones |
| 8 | Everything runs on the user's device | Privacy, no costs, no server to break | Route server |
| 9 | Limits are written in the page | People may decide about their health with it | Hiding them in the README |
| 10 | A yellow message on the map: "Tap the map to choose your start" | In his first test, Zaki thought he had to type. He did not see that the map can be tapped | Only grey text in the field |
| 11 | Up to 4 stops, and "come back to the start" | Real trips: home, gym, groceries, home. The phone could handle more; 4 keeps the page easy to read | Only from A to B |
| 12 | Time at each stop | After 60 minutes in the gym, the shade is in another place | One start time for the whole trip |
| 13 | Round walk of 20-60 minutes, also at jogging speed | For a walk or a run there is no destination | Asking the user to draw a loop |
| 14 | Benches: in the shade or in the sun when you pass, and "nearest bench in the shade" | A bench in the sun does not help on a hot day | Counting all benches |
| 15 | June, July and August | Heat waves come in all three months, and in August the sun is lower | One day in June |
| 16 | No trams and buses | There is no timetable data here, and it would make the page complicated | Trips with public transport |

## Open questions, with the first answers
1. **Would an older person open a web page before going out?** Zaki hopes so. One idea: at a senior club, people choose their walk together on the map. *To test.*
2. **Is "minutes in the sun" the right message, or is it "sit down here"?** Version 2 shows both. *To test.*
3. **What does a person do where the shade ends?** Zaki: walk faster to the next tree, or just accept it. That is a younger person's answer. *Ask older people.*
4. Go out with someone aged 65+ for 20 minutes. Where do they slow down, stop, or cross the street, and why?

## Next checks
- Field check on a clear summer day: 10-15 streets, three times a day, note sun or shade every 25 m and compare.
- Test with 5 people (3 older, 2 younger): can they find a shady walk without help?
