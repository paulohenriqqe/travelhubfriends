# Miliarium rules

The screens come from TravelHub (`app_travelhub`) and follow the same rules. What is different here is in "Files" and "Together".

## Files
- `config.js` has the public keys, the map addresses and `APP_VERSION`. Code lives in `assets/`, one file per subject. No build: what is in `main` is the site. The service worker keeps each version whole and only asks for `config.js` when the app opens: **a publication without a new `APP_VERSION` reaches nobody**; a new file of `assets/` goes in the list of `sw.js`.
- Cities and map outlines are read from `app_travelhub` (`SHARED`): both sites are on the same address.
- That also means one `localStorage` for both. Keys here start with `thf:`. The ones of TravelHub are only read, never written. Cache names start with `thf-`.
- One helper for each job, never a second copy: `cityKey` compares names, `countryIso`/`countryName` know the countries, `daysText`, `plural`, `andList`, `formatDateRange` and `longDay` write the words, `newestFirst` and `byName` sort, `sharedFile` reads the files of TravelHub, `buildPlaces` says where each moment is, for the map and the Home.
- `renderMapLayer` draws only with Mapa open: hidden, the map has no size and framing it breaks it.
- Read rules (RLS) compare with a list asked once (`trip_id in (select private.my_trips())`), never with a function called for each row.
- Never publish a secret key, copies of moments or files with personal data. Tests use invented data.
- Before publishing: `node --test tests/*.cjs`. A change in `supabase/schema.sql` must still run over the database that exists, and is run in Supabase before the site goes up.

## Together
- A moment is saved whole in `trips.journey`, only through `save_moment`, which checks the version. Who made it edits it; everyone in it edits the plan (`itinerary_items`).
- Who goes is a fixed name (`people`), made from the companions of the moment. The invite is of the person (`person_link`): one link that links the name to an account and calls it to every moment with that name, except the ones left out or cancelled. `peek_invite` is the only function open without an account and says just enough for the welcome; a moment in secret counts there but is not named. Whoever accepts also gets the one who invited among their own names (`private.know`).
- Nobody enters a moment without a yes. Being called (`private.ask`) leaves a row in `pending`, answered in Avisos > Pendentes (`pending_moments`, `answer_pending`); only then `trip_members`, which decides who sees what. Somebody with an account is called when a moment is marked with their name or leaves the secret; saving again never insists with who refused or left, only a tap in Chamar (`share_with_person`).
- Every participant edits the moment (`save_moment`). Only who created it deletes, cancels, puts in secret, sends links and takes people out. The names are always of the list of who created it, whoever writes them.
- Moments that a friend lived without me are **prepared** (`prepared`, `prepare_moments`): they wait in Pendentes and enter the friend's account by the friend's tap in Aceitar (`keep_prepared`). From then on only the friend sees and changes them. The friend may allow somebody (`helpers`, `allow_helper`, off until they turn it on at the sign-up, in Pendentes or on the person's page) to put moments straight in the account and correct the ones put there (`journey.fed`), as long as the friend has not changed them. It gives no right to see anything. Without it, nobody writes in the account of somebody else.
- Two people may save the same moment at once: `TravelHubModel.merge` keeps what each one changed since both opened it, and only a field changed by both is asked (`saveOver` in `journeys.js`).
- No code inside the HTML (`onclick`): the security policy of `index.html` refuses it. Buttons that change the page use `data-go`. Libraries have a fixed version and its `integrity`; to update one, change the address, the hash and `sw.js`.
- Deleting an account (`delete_account`, Perfil > Conta, asks the password): the moments with nobody else are deleted; the ones with friends go to who joined first, where the one who left stays as a name without an account, and `ways` is removed because it says where that person lived.
- In the video, a stretch is drawn from `roads` in `trip-video.js`: one line for each pair of cities and kind of way (land, plane, ship), so the way back runs over the way there. Never build the line from the direction of the trip.
- Where one leaves from (`#partida`, `assets/homes.js`) changes with time: `homes.places` holds the cities from today back, each with the month or year of the move, saved by `save_homes`, read only by the person; today's city is copied to `profiles.city`. A new account is asked once, before Pendentes, going back only to the year of its first moment; who already had an account sees a line in Início. In the moment of a friend, `Ways` starts from the viewer's own city of that date, not from the owner's.
- To feed moments told in plain words, use `Feed` (`assets/feed.js`) in the signed-in app: `Feed.mine(rows)` for the ones we lived together (with the friends in `people`), `Feed.to('Name', rows)` for the ones of the friend alone. It finds the cities, skips what is already there and says what is missing in each row. Without the UF or the country, or without the dates, ask; never guess.
- Privacy: an account is private by default. Open, only linked accounts (`private.linked`: one invited the other) see the summary of `profile_moments`: name, dates and cities of what the person created, never who went, the plan, costs or notes. A secret moment (`journey.secret`) is never in it, and nobody is called to it by itself; becoming secret changes its general link. City and privacy are read only by `company()`. Everything of it is in `#perfil/privacidade`.
- Perfil (`#perfil`, `/conexoes`, `/conta`, `/editar`), the page of a person (`#pessoa/id`) and Avisos (`#avisos`) are pages, never windows. A window (`Panel`) is only for an item of the plan, an invite and a code.
- Notices are written by the database (`private.notify`), one per person, moment and kind until it is read. They live in the app; there are no messages to the phone.
- Login: `Manter conectado` keeps the session for 60 days on the device (`thf:seen`), otherwise only in the tab. The password is never kept by the app, only offered to the browser. The link to change it comes back with `type=recovery` and opens in any browser (`fromLink`).
- Installing (`assets/install.js`): one tap where the browser offers it, the steps on the iPhone. The line in the Home is only for phones and rests a month when put off; the way is always in Conta.
- In somebody's open profile only the moments I am in too can be opened.
- Photos are cut to 320px on the device and kept in `profiles.avatar`.
- Sobre mim shows how much of Brazil (27 UFs) and of the world (195 countries: UN members, Vatican and Palestine) with `Reach.markup`, the same one in an open profile. No stamps and no floating card: it must not look like Airbnb.
- Retrospectiva (`#retrospectiva`, `#retrospectiva/2026`, `assets/retro.js`): all the years, then one. Counts concluded moments only, by the year they start; a block or a tag without data is not drawn. In the UFs of each year, lime is the first time, dark lime a return in that same year and grey, with the letters, a known one left for another year; pink and dark pink are the same for what is ahead. The visited cities are lights on a night map (`assets/capitals.js`), only to look at. The videos (`assets/videos.js` is the window) are drawn on a canvas frame by frame, compressed with `VideoEncoder` and put in an MP4 by `assets/mp4.js`: no server, no library, no real time. The globe (`assets/globe.js`) is a WebGL sphere with the Blue Marble tiles of NASA GIBS, free and without a key. How one went to each city and came back lives in `journey.ways` (`assets/ways.js`); what was not said is a guess and is marked "conferir". Marks of a chart carry `data-tip` for the label on hover.
- One name per person, tag and artist, also in the stops: `TravelHubModel.normalize` splits joined names ("Praia,Show") and `Social.tidy` saves the old ones again. Names are corrected and joined by `rename_person`.
- Who goes to each city: everyone, unless the stop has `onlySome` and its own `travelers` (empty is only who made the moment). `TravelHubModel.normalize` drops the list when it says nothing. Somebody added in a city goes only there; added in Acompanhantes, everywhere. A shared cost is split by who is in its city (`sharers`). This never changes who sees the moment: it is always seen whole.
- Tags and artists are organised in `#perfil/tags`: change the name, delete, or put another in the place, in all of the owner's moments at once (`change_label`). The tag `Conexão` is a mark of the route and never appears there.
- Faces (`face`): photo or two letters, in bright green (`--live`) for who has an account and grey for who is only a name; the same in the names of the editor and of the picker. Green is only for this. In Conexões they stand without boxes, with room between them.
- A `select` keeps its native behaviour; its open list is drawn by CSS (`appearance: base-select`) only with a mouse. Phones open their own list.
- Any new rule of who sees what goes in the database (RLS or a function), not only on the screen.
- `Panel` in `assets/social.js` is the window for forms and people; `Sheet` is for choices from a list.
- A moment has four parts, one at a time (`Journeys.tab`, `data-tab`): Resumo, Roteiro, Pessoas and Custos. The part goes in the address (`#momento/id/roteiro`); going back leaves the moment. During the trip it opens in Roteiro.
- The plan (`assets/plan.js`) shows one day at a time under a strip of days, and is born with the days and cities of the moment: nothing is saved until somebody fills it. What is missing (way in, between cities, way home, where to sleep) has a dashed picture, in its day and in Reservas (Resumo), and goes away by itself once filled. A stay, a flight or a transport can end on another day (`end_date`, `end_time`).
- The order of the cities changes in Rota (`ordering` in `journeys.js`, `JourneyRoute.reorder`): each city keeps its days, and its items of the plan go with it if the person wants (`Plan.following`); flights and transports stay on their date.
- An item is written in its own place, never in a window: `form` puts a `.plan-edit` where the item goes. While it is open nothing redraws the page (`Plan.busy`), and leaving it with something written asks first. "Jantar 20h" fills the hour and the kind (`understand`). An edit sends only the fields that changed.
- The way there, between the cities and home is one road in Resumo (`Ways.road` inside `routeMarkup`), with the vehicle between two places. The dates are in the top of the moment.
- A flight, a transport or a stay is "A reservar" until somebody turns on "Já está reservado" (`booked`): Reservas counts only what is booked.
- Each cost keeps its currency, any one with a rate and a name (`Money.names`, `Money.picker` in `assets/money.js`); `Money.of` converts it to the one on the screen (`Money.shown`) with the rates of the day from Frankfurter (free, no key), kept on the device.
- Custos works like Tricount and has two sides: **Gastos** (the total, my part, one bar with the kinds, the list) and **Acerto** (one person at a time, chosen in a list: owes or receives, paid beside the own part, with whom to settle). Each number is in one side only. The phone shows one side at a time, the computer both. Who paid is a mark with the colour and the letters of the person, dashed while nobody paid. What is a choice is a list (`select`); the names to divide only appear when it is not among all.
- An expense says who paid (`paid_by`: '' nobody yet, `cada` each one paid the own part, or a person: the id in `people`, or of the account without a name) and who shares it (`shares`: `{id: weight}`; empty is everybody of that part of the trip, by the same). `share_how` says if the weights were written as `partes` or `valores`. `assets/split.js` does the sums in cents, without losing one, and finds the fewest payments.
- The rate is the one of the day until the group writes its own (`journey.rates`, in reais for one unit, `Money.own` while the moment is open); anybody in the moment may write it, and it counts for what is still to pay. An expense already paid in another currency has the rate of its payment, which can be changed in its form.
- A debt is kept in reais by the rate of the day of the payment (`paid_rate`): a new rate never changes an old debt. A payment between two people is an item of the category `acerto`, with `paid_to`: it is not a cost, nor in the plan, and joining the two names deletes it.
- The plan is only written, with no map in it: hour, picture, words and cost, each in its column. Places open in Google Maps from the open item and from the foot of the day.
- The top of a moment (name, places, tabs) is the same in its four parts: same sizes, same heights.
- The screens of a moment are short: one line for each thing, one place for each number, and what is rare (cancel, secret, delete) inside Mais opções.

## Look
- One stylesheet: `assets/app.css`. No inline styles beyond a size or a colour that comes from the data, no second sheet, no new colour or text size without changing the rules here.
- The look is a map at night: near black (`--page`), night blue (`--card`), paper (`--ink`), lime (`--action`, `--been`) and pink (`--going`). It is always dark: there is one look and no switch. One typeface, Inter: titles in 600 (`--title`), what stands out in 500 (`--strong`), nothing heavier, never capitals only. Text is `--text` or `--small`: 14.5 and 12.5 on the computer, 14 and 12 on the phone (menu 11). Inputs are 16px on the phone, or the iPhone zooms the page. The name is Miliarium and the mark is `icons/logo.svg`, a map pin with an m; the address is still `travelhubfriends`.
- Over a solid colour (paper, lime, pink, a kind of cost) the letters are always dark (`--on`). A surface is `--page`, `--card` (fields, windows, panels) or `--sky` (what one touches).
- On the computer the menu is on the left (`--side`), a shade above the page (`--bar`), and the chosen page is lit with its picture in lime; under 1100px it keeps only the pictures; on the phone it is at the bottom. **Every page starts at the same margin and has the same width** (`--pad`, `--wide`): never give a page its own `max-width` or centre it.
- Colour always says something. Lime is where you have been (`--been`), the main action and the chosen tab (`--action`); pink is what is ahead (`--going`) and what is still missing (`--peach`, `--rust`); coral (`--red`) is an error, a removal or a holiday. In a list, the picture of what is past is grey: lime is kept for maps, days and bars. The other colours are of a kind of cost (`is-voo`, `is-hospedagem`…), the same in the plan, the bookings and Custos or, in Custos, of a person (`TONES`). A picture without a meaning of its own has no square behind it.
- Spaces come from one scale: 2, 4, 8, 12, 16, 24 and 32. Another number only where something has to line up (the road, the hour of the plan). On the computer what filters a page stands on the line of its title (Momentos, Calendário, Retrospectiva), and short lists stand two by two (people, tags, privacy, the parts of the retrospective).
- No picture before a title, no pale box behind a list, no shadow under what does not float. Lists are lines, like a timetable. Corners: `--corner` for what one touches, `--round` for pictures and panels.
- Tabs are words with a thick line under the chosen one (`.segmented`), everywhere but over the map.
- Every map has the sea: `--sea`, a lighter band along the coast (`--shore`, `--shore-near`), land in `--ground`, neighbours in `--around`. The same colours are in `MAP_COLORS`. What lies over a map is thin and lets it show through (`--glass`), never a solid block. Names over a map are small labels (`.pin-name`), lime or pink under the pointer together with the place itself (`MapLook.light`) and when it is the chosen one; `Cover.placeNames` finds where they fit and hides the ones that do not.
- Maps are only in the Home and in Mapa. In the Home the next moments have the map of their own cities (`data-cover`, `assets/cover.js`), dark lime when lived and dark pink when ahead, always with the name of the UF or country on it. Everywhere else a moment is its icon and its name, without a map (`.moment-icon`, `.ticket`), until there are photos.

## Shared pieces (use them, do not draw new ones)
- `heading`: title of a part, with a short note at the end. `tile`: the picture before a name, or a state/country code; `kindTile` for a kind of cost.
- `momentCard`: a moment. `{ map: true }` is the picture of the Home (`.card`); without it, a line with the icon, the name, where and when (`.ticket`), used in Momentos, with the year on the left (`.shelf`).
- `listRow` / `.row`: every plain list, and the moments of one chosen place, where the same map would repeat. The whole row opens the item; no edit button per row. `tripIcon` picks the picture of a trip from its name, tags and artists.
- `rankRow` / `.rank`: every ranking, with one horizontal bar. Counts always say their unit (`5 momentos`).
- `.road`: every route, in the trip and in the editor. In the trip it is a line of the metro: one colour (`--track`), pink ahead and lime behind, with the name of the vehicle in thin letters of that same colour beside each stretch (`.by`), without pictures.
- `.tag`: short status in pink. `.notice`: something missing, with its fix as a button.
- `Sheet` in `assets/pickers.js`: every choice from a list.
- Icons come from `assets/icons.js`. After using a new Lucide name, run `node tools/build-icons.cjs pasta-do-lucide/icons`.

## Words
- What the user records is a **momento** (masculine: planejado, concluído, novo), never viagem. The code keeps its old names (`journey`, `trip`).
- A moment is always shown by its name; the city is support text.
- Short labels in Portuguese, sentence case. No help paragraphs: what needs explaining goes behind the "i" (`info(text)`), beside its title. A warning that changes what somebody does stays in sight.
- Do not join facts with dots or arrows; use a comma. Do not repeat a status already shown in the same row.

## Pages
- Every screen is a page with its own address (`assets/pages.js`): Início, Momentos, Mapa, Calendário, a trip and the editor. The logo and the title of any page lead to Início. The back button of the browser and of the phone must keep working.
- Home fits one screen, without scrolling, from 1280x600 up and on a common phone: the next three moments as pictures that take the height left (on the phone the next two, one under the other, and a button to the others), then one box in the same thirds, with a thin grey line between the totals, the days per year and the map of Brazil. On the phone the map stays in Mapa. Recent moments live in Momentos and rankings in Mapa: do not bring copies of them to the Home, and make room before adding anything.
- The place of the next moments is never blank: with one or two, a panel to plan fills the row; with none, the last moments; without any moment, the map of Brazil and an invitation to begin.
- Changing page asks for news by itself (`Account.refresh`, at most every 4 seconds) and never touches a form or an open window. While it asks, only the arrow turns.
- The name of a country or UF on a picture stays on its own ground; only a place too small for it has the name on the sea, beside its own dot. In a moment with several, a name that does not fit is left out. Every country a moment passes through is painted.
- The cards of a row have the same lines: name, city, dates. The city is said even when the name of the moment has it.
- Say each thing once. A number, a place or a status that is already on the screen is not written again; a list or a ranking lives in one page only.
- Only finished trips count in totals and rankings. Planned days appear in pink beside the finished ones.
- Search and filters live only in Momentos.
- Map: one level at a time (UFs, Cidades, Países); say UF, never estado, and always "8 de 27 UFs", "1 de 195 países"; the list on its left shows the same level, and pointing at a line there colours the place and its label on the map. Every country and UF shows its name under the pointer, one label at a time, above the pins. The world has no end sideways; above and below there is only sea. In Cidades the land has no colour.
- Choosing a city in the list takes the map to it and dims the others.
- One lime button per screen: Novo momento, or Editar momento on the page of a moment (a round pencil on the corner of the phone).
- Page of a moment: large icon and name with the place, facts in a line, box with the dates and the action, then route, who goes, plan, costs, details and history split by thin lines.
- On the map, lime is where he has been, brighter with more moments (a vertical scale over the map gives the numbers); pink is where he is going, plain on UFs and countries and a star of four points on cities. Pointing at a place lightens its own colour, never turns pink into lime.
- Totals on the Home come in three groups: Até hoje, No Brasil (UFs and Brazilian cities), No mundo (countries and all cities).
- Momentos: "Vem aí" first, the nearest on top, then what has been lived, year by year. What is ahead says when it comes; what is past says how many days it took, unless it was one.
- On the phone the map takes the whole screen and the list is a drawer over it (`assets/map-look.js`), moved by the page's own scroll: low, half (where it opens) and full, with a button to come back to the map. `MapLook.framing` says which part of the map is free, and every framing uses it.
- On the computer the map and the calendar never scroll; only the list beside them does.
- Calendário only shows moments and holidays (national, state and city of São Paulo, `assets/holidays.js`): days painted, holidays in red with their names side by side under the month. Touching a painted day shows its moment there; the moment opens from it. Weeks start on Sunday, here and in the date picker. On the phone, sliding sideways changes the year and keeps the month. Months stand 1, 2, 3, 4 or 6 in a row, never 5, so the last row is full; with 6 the whole year is in sight. No suggestions, no symbols without a name.
- Overseas territories are separate from their country in `assets/geo/world-countries.geojson`: a trip to France does not paint French Guiana.
- Save feedback uses the message at the bottom. What is missing in the editor is said on the field itself; a failed save stays above the save button. Errors stay until they are closed. Removing a city offers Desfazer.
- An empty screen always has the button for the next step.

## Trips and route
- Destinations are one visible route (`assets/route-editor.js`): order, days per city and dates that follow each other. The first city is the arrival and the last is the departure, so a trip can enter by one city and leave from another. Dates set by hand stay fixed.
- Every number says its unit. Days are only asked when there is more than one city; a single city takes the whole trip.
- A connection (`Só conexão`) is a city only passed through: a ring on the road and on the map, no days, counted in cities, UFs and countries but never in "Mais visitados" nor in the number of moments of a place. It is stored as the stop's tag `Conexão` (`TravelHubModel.normalize` turns it into `connection`).
- `Dias na cidade` is optional. Never count the whole trip as days of each city.
- People, tags and artists open the shared sheet with tick marks; do not bring back dropdowns under the field, the phone keyboard covers them. Prefer existing names; create only when none matches; mistaken suggestions can be removed there.
- One name per item: `TravelHubModel.list` splits `;`, `,` and line breaks. Never store several names in one entry.

## Places
- City search covers the whole world without choosing a country first, by the Portuguese name, and shows the country (or UF) under each city. They are built in `app_travelhub`.
- Location pickers use the offline `assets/data/places` dataset: `index.json` first, then country files on demand. No online IBGE or geocoding calls.
- Brazil offline places come from the official IBGE municipality list; the auxiliary coordinate CSV only fills `lat/lng`.
- A missing city can be typed by hand; only set `lat/lng` when an offline record provides them.

## Phone
- One vertical scroll per screen; only the pictures of the Home slide sideways, save button always visible in the editor, touch targets of 44px.
- One finger moves the map, two fingers zoom it; the drawer is what scrolls.
