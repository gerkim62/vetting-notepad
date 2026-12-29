# View 360 Recorder for VetPad

Records a View 360 journey and reports which steps VetPad could do, where each value is, and what to wait for.
Built around the SIM swap steps in SAKA SCEK-0002 and the item IDs in Vetting Notepad 4.2.1.

## Install
1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and pick this folder.

It works on tabs that are already open, so you do not need to reload View 360.

## Record a swap
1. Click the recorder icon, then **Start recording**. The icon shows a red **REC**. Nothing appears on View 360 itself.
2. Do the swap as usual. Everything is recorded automatically, and you can handle several customers in one go. After an hour it saves that part between customers and carries on in a new one.
3. Click the icon again, then **Stop recording**, and open the recording from the list.
4. Look through **Text that was kept** and click any customer detail to hide it. Then click **Download recording**.

Record at least 3 swaps, including a declined one, then use **Compare recordings** to see which steps are the same every time.

## What is recorded
| | |
|---|---|
| Actions | Clicks, typing, pasting, choices, Enter and Escape, copying, and time spent away from View 360. Also whether you or an extension did it. |
| Visible screen | The open dialog or page: stage, headings, tabs, boxes, buttons (on or off), label and value pairs, tables, checks with their tick or cross, messages. Each says whether it was on screen, needed scrolling, or was covered. |
| DOM | The page structure each time a new kind of screen appears, without styles and scripts. |
| Data requests | Method, address, status, time, and every field sent and returned. |
| Waiting | How long until the response, the end of loading and the last change, after every action. |
| VetPad's own lookups | Whether "Bio Card", "Search Results of:", `calling_number` and the rest still exist. |

## What is not recorded
- Real customer values. `0711222333` becomes `‹phone#1:0xxxxxxxxx›`. The same value gets the same placeholder everywhere, so the report can still tell where a typed value came from. The real values stay in memory and are dropped when you stop.
- Passwords, PINs, PUKs, one-time codes, request headers and the contents of sign-in requests.
- Screenshots, other websites and other extensions' windows.

Nothing is sent anywhere. Recordings stay in this browser until you download or delete them.

Names, phone numbers, IDs, dates, serials, balances, M-PESA receipts and order numbers are masked. View 360's own wording, tariffs, statuses and request names stay readable. Masking follows rules, so a name in an unusual place can be missed. That is why step 4 matters.

## Change it
`swap.js` holds the stages, VetPad items, checks and lookups. When View 360's wording or VetPad changes, edit that file only.
