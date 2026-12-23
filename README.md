# AI-Generated Content Disclosure

This app is shamelessly vibe coded. I'm just a guy who wants to get good sleep, not a circadian biologist, so I'm not sure how good the sources are. But, as someone who uses this app myself, it works flawlessly for getting you into biphasic sleep.

# Scotoperiod

Enter your location, date, and age to get an accurate map of when you should be falling asleep, based on data gathered from modern-day hunter-gatherer tribes like the Hadza as well as historical records from northern Europe and other places. Your screen gets tinted and dimmed automatically after sunset, and more so when you should be asleep. Manual mode offers much more customization than other softwares like f.lux and Iris, allowing you to make a custom graph of the whole day.

## Setup

1. Install it on [Windows](#windows), [Mac](#mac) or [Linux](#linux).
2. Enter your computer's brightness if it asks (300 is usually fine for normal laptops/monitors)
3. Type your city and set your age.
4. Pop a melatonin pill 1 hour before bed, if needed.
5. Get 15 minutes of morning sunlight each day to lock in your new circadian rhythm!

If your screen doesn't report how bright it gets, you're asked for its peak brightness in nits. Look up your laptop or monitor's model to find it, or leave the number as it is. To change it later, run setup again on Windows, or choose **Screen brightness** from the app's icon on Mac and Linux.

To update, install the [newest version](https://github.com/Zarch1000/Scotoperiod/releases/latest) over the old one. Your settings stay.

### Windows

Windows 10 or 11.

1. Download [**ScotoperiodSetup.exe**](https://github.com/Zarch1000/Scotoperiod/releases/latest/download/ScotoperiodSetup.exe).
2. Open it and press **Install**.

Windows may say it protected your PC, because the installer isn't signed. Choose **More info**, then **Run anyway**.

To remove it, open Windows Settings, then **Apps**, then **Installed apps**.

### Mac

macOS 13 or newer, on Apple silicon or Intel.

1. Download [**ScotoperiodSetup.dmg**](https://github.com/Zarch1000/Scotoperiod/releases/latest/download/ScotoperiodSetup.dmg) and open it.
2. Drag **Scotoperiod** into **Applications**, then open it from there. If you're updating, quit the old one first.
3. The first time, macOS blocks it, because the app isn't signed with a paid Apple account. Open **System Settings**, then **Privacy & Security**, scroll down, and choose **Open Anyway**.

To remove it, turn off **Open at startup**, quit it, and drag it from Applications to the Trash.

On some MacBooks with an M5 Pro or M5 Max, macOS ignores apps that color the built-in screen. Turning off **Automatically adjust brightness** in the Displays settings may help.

### Linux

Open a terminal and run:

```sh
curl -fsSL https://github.com/Zarch1000/Scotoperiod/releases/latest/download/ScotoperiodSetup.sh | sh
```

It installs for you alone, and asks for your password only if your system lacks the web view it needs. Then open **Scotoperiod** from your apps menu.

It knows how to add what's missing on Ubuntu, Debian, Mint, Fedora, Arch and openSUSE. The screen changes on any X11 desktop, and on Wayland with GNOME, KDE Plasma, Sway, Hyprland and others that support wlr-gamma-control. Anywhere else, the app says it can't, and only the calculator works.

To remove it, run `~/.local/bin/scotoperiod --uninstall`.

## Use

The big **Auto** switch at the top decides who sets the light.

- **Auto on:** your screen follows the place and age in the calculator. Its color and brightness move with the sun and your sleep times, and update by themselves every day. Looking at another date doesn't change your screen, which stays on today by your computer's clock. The calculator goes back to today when you reopen the window.
- **Auto off:** you set the light, and it stays the same every day. The calculator is just for show. Click a line to add a point, drag to move it, right-click to remove it. Shift-drag moves the whole line. Ctrl+Z undoes.

Also:

- **Too dark?** Press **Ctrl+Alt+L** anywhere (**Control+Option+L** on a Mac) to pause the light, and again to resume. If that does nothing on Linux, your desktop is using those keys or doesn't let apps listen for them: in its keyboard settings, add a shortcut that runs `~/.local/bin/scotoperiod --pause`.
- **A place in another time zone** is followed at its own hours: 9 PM there is 9 PM on your clock.
- Closing the window leaves it running. To quit, use its icon next to the clock, or in the menu bar on a Mac. Some Linux desktops don't show such icons: right-click Scotoperiod in the apps menu instead.

Don't use f.lux, Iris, Redshift, or your system's own Night Light or Night Shift while using this, as the tints will stack or fight. On Windows and some Linux desktops, if another app already controls the screen's color, Scotoperiod says so and waits for it to close.

## What goes online

City searches go to [Open-Meteo](https://open-meteo.com). The app sends nothing else.

Until you choose a city, the app guesses one from your computer's time zone.

## The science

*Scotoperiod* means the dark part of the day. Its length, and your age, are what the calculator works from.

This is a model built on the studies below, not medical advice. The studies give the overall pattern. The exact curves between their findings are estimates from our good friend claude.

### People without electric light don't sleep at sunset

Yetish and colleagues (2015) put activity trackers on the Hadza of Tanzania, the San of Namibia and the Tsimane of Bolivia.

- They fell asleep about 3.3 hours after sunset on average, and usually woke before sunrise.
- They slept 5.7 to 7.1 hours a night, nearly an hour more in winter than in summer.
- They slept while the air was cooling, and tended to wake near the coldest part of the night. The dial marks that point as the thermal nadir.
- Naps were uncommon: under 7% of winter days and under 22% of summer days.

### Long nights can split sleep in two

Wehr (1992) kept volunteers in the dark for 14 hours a day for about a month. Their sleep spread out and usually divided into two bouts, with one to three hours awake between them. Wehr's group (1993) also studied how melatonin and prolactin, two hormones of the night, respond to its length.

Ekirch (2001, 2005) collected more than 500 references to a "first" and "second" sleep in diaries, court records and medical books from before the industrial age. In the hour or so between, people prayed, talked, tended the fire or thought over their dreams. The calculator calls this gap the Watch.

Historians still argue about how common this was. Boyce (2023) reads some of the same sources differently, and the groups in the Yetish study, who live nearer the equator, slept in one stretch.

### Age moves your clock

Roenneberg and colleagues (2004) found that sleep gets later through the teens, peaks around age 20, then drifts earlier for the rest of life.

| Age | Shift from age 35 | Sleep at a 12-hour night |
| --- | --- | --- |
| 8 | 33 min earlier | 9h 12m |
| 12 | about the same | 8h 48m |
| 16 | 1h 1m later | 8h 22m |
| 20 | 1h 23m later | 7h 54m |
| 28 | 28 min later | 7h 32m |
| 35 | none | 7h 12m |
| 50 | 22 min earlier | 6h 59m |
| 68 | 45 min earlier | 6h 43m |
| 85 | 1h 6m earlier | 6h 27m |

These are the calculator's values.

### Someone is always awake

Samson and colleagues (2017) tracked a Hadza camp for 20 days. All of them were asleep at once for only 18 minutes in total. Someone was awake, or sleeping lightly, 99.8% of the time between the first person falling asleep and the last one waking. They suggest that mixed ages kept watch over the group without planning to.

The calculator shows the same spread. At a Hadza camp in mid-July, in solar time:

| Age | Asleep | Awake |
| --- | --- | --- |
| 16 | 10:13 PM | 6:36 AM |
| 20 | 10:36 PM | 6:30 AM |
| 38 | 9:08 PM | 4:18 AM |
| 68 | 8:28 PM | 3:11 AM |

### Near the poles, the sun stops helping

With no sunrise or sunset for weeks, the body loses its main time signal. Left alone, the human clock runs slightly long, at about 24.2 hours (Czeisler 1999), so sleep can drift later unless meals, work and company hold it in place. Arendt (2012) reviews this in polar residents, Bohlen (1970) studied daily rhythms in the Iñupiat of Wainwright, Alaska, and Paul and colleagues (2015) found many high Arctic residents sleeping out of step with their melatonin in June.

None of this shows that people there naturally sleep in many short naps. The calculator uses fixed anchors for polar day and night, and marks the result as decoupled.

### How the calculator works

1. **The sun.** Latitude and date give sunrise, sunset and the length of the night (Spencer 1971).
2. **Falling asleep.** 3h 15m after sunset when the night is 12 hours long, and as little as 1h 9m on the shortest summer nights. Past 12.9 hours of dark, each extra hour adds about 26 minutes, up to 2h 21m.
3. **Age.** The shift in the table above moves the whole night.
4. **How long.** The sleep in the table above, plus up to 28 minutes in winter or minus up to 20 in summer.
5. **One sleep or two.** Under 12.9 hours of dark, one. From 12.9 to 13.6, a brief gap opens. Beyond that, two sleeps, 52% and 48% of the total, with a Watch of 57 minutes that grows to 2h 21m by 18 hours of dark.
6. **Clock time.** Longitude, time zone, daylight saving and the sun's yearly wobble of up to 16 minutes turn solar time into the time on your wall.

For age 35, in solar time:

| Latitude | Late June | Late December | Watch in December | Two-sleep nights a year |
| --- | --- | --- | --- | --- |
| Equator | 9:16 PM – 4:28 AM | 9:16 PM – 4:28 AM | none | 0 |
| 20°N | 9:29 PM – 4:34 AM | 8:47 PM – 4:22 AM | 17m | 0 |
| 30°N | 9:37 PM – 4:38 AM | 8:45 PM – 5:07 AM | 1h 1m | 46 |
| 40°N | 9:47 PM – 4:42 AM | 8:42 PM – 5:26 AM | 1h 17m | 96 |
| 51.5°N (London) | 10:04 PM – 4:56 AM | 8:36 PM – 5:57 AM | 1h 46m | 124 |
| 55.9°N (Edinburgh) | 10:14 PM – 5:07 AM | 8:33 PM – 6:15 AM | 2h 2m | 132 |
| 60°N | 10:35 PM – 5:27 AM | 8:29 PM – 6:30 AM | 2h 21m | 138 |

South of the equator the seasons swap.

### How Auto sets the light

| When | Color | Brightness |
| --- | --- | --- |
| Day | 6500K | 100% |
| Twilight, evening and morning | fading between the two | 100% to 50% |
| Dark, until bedtime | 1900K, a campfire | 50% |
| Asleep | 1200K, deep amber | 35% |
| The Watch, between two sleeps | 1900K | 50% |
| Waking to first light | 1900K | 50% |

The screen fades with the sky. It starts at sunset and reaches campfire light when the sun is 6° below the horizon, the end of civil twilight, when it gets too dark to see without a lamp. That takes about half an hour in most places and longer farther from the equator. Mornings run the same way in reverse, ending at sunrise.

The change to sleep light takes the last 20 minutes before bed. The changes around the Watch take at most 10.

Brightness is a filter over your screen, not its backlight. 50% halves each pixel's value, which comes to about 22% of the light. The mouse pointer is filtered too.

Your body clock reads light mostly through cells in the eye that respond to blue and, less so, green. At 1900K the screen's blue is already fully off. At 1200K most of the green is gone as well.

Scientists measure this kind of light in melanopic lux. An expert group (Brown 2022) recommends at most 1 at the eye while you sleep, and at most 10 in the three hours before bed. By this app's estimate, a laptop showing an all-white page in sleep light gives well under 1. The app works this out from your screen's peak brightness, size and backlight, seen from 60 cm away. On a screen bright or big enough to pass 1, it lowers the brightness until it doesn't.

No light has been proven to have zero effect on everyone, and the same experts say to keep the bedroom as dark as possible. The app only controls your screen, so lamps and other devices still count.

### Sources

- Arendt J (2012). Biological rhythms during residence in polar regions. *Chronobiology International* 29(4), 379–394. [doi](https://doi.org/10.3109/07420528.2012.668997)
- Bohlen JG (1970). Circadian and circannual rhythms in Wainwright Eskimos. *Arctic Anthropology* 7(1), 95–100.
- Boyce N (2023). Have we lost sleep? *Medical History*.
- Brown TM and others (2022). Recommendations for daytime, evening, and nighttime indoor light exposure to best support physiology, sleep, and wakefulness in healthy adults. *PLOS Biology*. [doi](https://doi.org/10.1371/journal.pbio.3001571)
- Czeisler CA and others (1999). Stability, precision, and near-24-hour period of the human circadian pacemaker. *Science* 284, 2177–2181. [PubMed](https://pubmed.ncbi.nlm.nih.gov/10381883/)
- Ekirch AR (2001). Sleep we have lost: pre-industrial slumber in the British Isles. *American Historical Review* 106, 343–387.
- Ekirch AR (2005). *At Day's Close: Night in Times Past*.
- Paul MA, Love RJ, Hawton A, Arendt J (2015). Sleep and the endogenous melatonin rhythm of high arctic residents during the summer and winter. *Physiology & Behavior* 141, 199–206.
- Roenneberg T and others (2004). A marker for the end of adolescence. *Current Biology* 14(24), R1038–R1039. [doi](https://doi.org/10.1016/j.cub.2004.11.039)
- Samson DR and others (2017). Chronotype variation drives night-time sentinel-like behaviour in hunter-gatherers. *Proceedings of the Royal Society B* 284, 20170967. [doi](https://doi.org/10.1098/rspb.2017.0967)
- Wehr TA (1992). In short photoperiods, human sleep is biphasic. *Journal of Sleep Research*. [PubMed](https://pubmed.ncbi.nlm.nih.gov/10607034/)
- Wehr TA and others (1993). Conservation of photoperiod-responsive mechanisms in humans. *American Journal of Physiology* 265, R846.
- Yetish G and others (2015). Natural sleep and its seasonal variations in three pre-industrial societies. *Current Biology* 25(21), 2862–2868. [doi](https://doi.org/10.1016/j.cub.2015.09.046)

Sun and color: Spencer (1971) for the sun's yearly path, Schlyter for its position, Wyman and others (2013) for color.

## Build it yourself

You don't have to build the installers to update them. Change the app, raise the version in `package.json`, and push to `main`. GitHub then builds and tests all three, and publishes them a few minutes later on the [Releases](https://github.com/Zarch1000/Scotoperiod/releases) page, where the links above always find the newest. If any of them fails, nothing is published, and the **Actions** tab says why. Without a new version number, they are tested but not published.

To try the Windows and Linux ones before pushing, build them into the `out` folder. This needs [Node.js](https://nodejs.org) and the [.NET SDK](https://dotnet.microsoft.com/download).

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

On a Mac, with Node.js and Apple's command line tools, run `npm ci && npm run build && sh mac/build.sh`.

`npm run dev` opens the page on its own in a browser, without screen control.

The page in `src` is the same everywhere. `windows`, `mac` and `linux` each hold a small app that shows it and colors the screen.
