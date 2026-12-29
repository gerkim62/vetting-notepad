# SIM swap: what VetPad can automate

Recorded 2026-12-25 06:15 UTC, 3601.0 s. Checked against VetPad 4.2.1. Customer details are placeholders: the same placeholder means the same value.

## Check first
- 12 customers were searched. The report treats each search as a new customer.
- Checks that match no VetPad chip: ‹text#86:8w›, ‹text#95:3w›, ‹text#96:4w›. Add them to CHECKS in swap.js.

## Swaps
- Swap 1: Result shown. 102.6 s, of which 20.7 s waiting for View 360 and 71.7 s in other windows. 12 clicks, 2 boxes filled.
- Swap 2: Result shown. 41.9 s, of which 10.7 s waiting for View 360 and 16.4 s in other windows. 12 clicks, 2 boxes filled.
- Swap 3: Result shown. 58.6 s, of which 22.5 s waiting for View 360 and 24.5 s in other windows. 10 clicks, 2 boxes filled.
- Swap 4: Result shown. 73.8 s, of which 6.9 s waiting for View 360 and 35.4 s in other windows. 14 clicks, 2 boxes filled.
- Swap 5: Stopped at: Enter the new SIMEX. 40.6 s, of which 7.7 s waiting for View 360 and 19.3 s in other windows. 8 clicks, 2 boxes filled.
- Swap 6: Result shown. 73.7 s, of which 19.9 s waiting for View 360 and 10.3 s in other windows. 13 clicks, 2 boxes filled.

## Steps
1. **Customer page and primary vetting**: click "Financial Services"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Financial Services"`
   - Wait: Loading indicator gone after 3.4 s
   - Requests: GET /:name/get-token (200, 379 ms); GET /financials (200, 440 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›) (200, 2.8 s)
2. **Customer page and primary vetting**: click "M-Shwari"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="tab"] with the text "M-Shwari"`
   - Wait: Page drawn after 5 ms
3. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([frequently dialed numbers])). Find out what it does there before you automate it.
   - Find it: `div:nth-of-type(2) > div > div > div:nth-of-type(1) > div > img`
   - Wait: Last response after 655 ms, page drawn after 655 ms
   - Requests: POST /graphql ([frequently dialed numbers]) (200, 597 ms)
   - Leads to: Enter the calling number
4. **Enter the calling number**: type "Calling Number" = ‹phone#2:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
5. **Enter the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_2v_`
   - Wait: Last response after 2.3 s, page drawn after 2.3 s
   - Requests: POST /graphql ([calling number checks]) (200, 2.3 s)
   - Leads to: Checks on the calling number
6. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 4.4 s, page drawn after 4.4 s
   - Requests: POST /graphql ([line checks]) (200, 4.4 s)
   - Leads to: Pre-checks on the line to swap
7. **Pre-checks on the line to swap**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 205 ms, page drawn after 328 ms
   - Requests: GET /:name/get-token (200, 368 ms)
   - Leads to: Secondary vetting
8. **Secondary vetting**: click "GSM Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Page drawn after 6 ms
9. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
10. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
   - Wait: Page drawn after 5 ms
11. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div:nth-of-type(2) > div:nth-of-type(2) > button`
   - Wait: Page drawn after 8 ms
12. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 11 ms
   - Leads to: Enter the new SIMEX
13. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#2:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): VetPad has it as "New SIMEX Serial"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
14. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#100:33w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
15. **Enter the new SIMEX**: click "Proceed"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Last response after 2.0 s, page drawn after 2.0 s
   - Requests: POST /graphql ([send swap]) (200, 2.0 s)
   - Leads to: Swap sent, waiting for its status
16. **Swap sent, waiting for its status**: click "Cancel PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `div:nth-of-type(5) > div:nth-of-type(3) > div > div > div > div > div > div:nth-of-type(2)`
17. **Swap sent, waiting for its status**: click "PROCEED"
   - VetPad can do this after your Proceed: The swap was already sent. This only asks for its status.
   - Find it: `#_r_3s_`
   - Wait: Last response after 11.2 s, page drawn after 11.2 s
   - Requests: GET /:name/get-token (200, 359 ms); GET /:name/auth/session (200, 369 ms); POST /graphql ([swap status]) (200, 11.1 s)
   - Leads to: Swap result
18. **Swap result**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
19. **Search the line**: type "search" = ‹phone#4:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
20. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
21. **Search the line**: type "search" = ‹phone#7:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
22. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 3.8 s, page drawn after 3.8 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.5 s); POST /graphql ([searchCustomerInfoV2]) (200, 1.4 s)
23. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
24. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Loading indicator gone after 11.4 s
   - Requests: GET /account-overview (200, 355 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.5 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 3.7 s); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 15.9 s)
   - Leads to: Customer page and primary vetting
25. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#36:1w›)). Find out what it does there before you automate it.
   - Find it: `div:nth-of-type(2) > div > div > div:nth-of-type(2) > div > img`
   - Wait: Last response after 2.2 s, page drawn after 2.2 s
   - Requests: POST /graphql ([SIM PIN and PUK] + ‹name#36:1w›) (200, 2.1 s)
26. **Search the line**: type "search" = ‹phone#11:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): The same value was already in Hodari box #hodari-calling-number
   - Find it: `input[name="search"]`
27. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
28. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
29. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Loading indicator gone after 12.8 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.3 s); POST /graphql ([searchCustomerInfoV2]) (200, 1.5 s); GET /account-overview (200, 367 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.4 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 4.1 s); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 16.0 s)
   - Leads to: Customer page and primary vetting
30. **Customer page and primary vetting**: click "Financial Services"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Financial Services"`
   - Wait: Loading indicator gone after 8.1 s
   - Requests: GET /financials (200, 489 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›) (200, 7.5 s)
31. **Search the line**: type "search" = ‹phone#19:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
32. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 5.4 s, page drawn after 5.4 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.6 s); POST /graphql ([searchCustomerInfoV2]) (200, 2.7 s)
33. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
34. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Loading indicator gone after 14.4 s
   - Requests: GET /account-overview (200, 367 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.5 s); GET /:name/auth/session (200, 351 ms); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 3.8 s); GET /:name/auth/session (200, 355 ms); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 15.8 s)
   - Leads to: Customer page and primary vetting
35. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([frequently dialed numbers])). Find out what it does there before you automate it.
   - Find it: `div:nth-of-type(1) > div:nth-of-type(2) > div > div > div:nth-of-type(1) > div > img`
   - Wait: Last response after 707 ms, page drawn after 707 ms
   - Requests: POST /graphql ([frequently dialed numbers]) (200, 649 ms)
   - Leads to: Enter the calling number
36. **Enter the calling number**: type "Calling Number" = ‹phone#18:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
37. **Enter the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_2v_`
   - Wait: Last response after 2.3 s, page drawn after 2.3 s
   - Requests: POST /graphql ([calling number checks]) (200, 2.2 s)
   - Leads to: Checks on the calling number
38. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 4.5 s, page drawn after 4.5 s
   - Requests: POST /graphql ([line checks]) (200, 4.5 s)
   - Leads to: Pre-checks on the line to swap
39. **Pre-checks on the line to swap**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
40. **Pre-checks on the line to swap**: click "GSM Details"
   - Leave to the agent: Moves on after checks or vetting. The agent decides that.
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Page drawn after 16 ms
   - Leads to: Secondary vetting
41. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
42. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
43. **Secondary vetting**: click "M-PESA Balance: Ksh. 0"
   - Leave to the agent: Moves on after checks or vetting. The agent decides that.
   - Find it: `div:nth-of-type(1) > div:nth-of-type(2) > div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1)`
   - Wait: Nothing changed on the page
   - Requests: POST /graphql (‹name#55:1w›) (200, 1.1 s)
44. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(2) > button`
   - Wait: Page drawn after 5 ms
45. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 15 ms
   - Leads to: Enter the new SIMEX
46. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#6:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): VetPad has it as "New SIMEX Serial"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
47. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#213:27w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
48. **Enter the new SIMEX**: click "Proceed"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Last response after 2.3 s, page drawn after 2.3 s
   - Requests: POST /graphql ([send swap]) (200, 2.3 s)
   - Leads to: Swap sent, waiting for its status
49. **Swap sent, waiting for its status**: click "PROCEED"
   - VetPad can do this after your Proceed: The swap was already sent. This only asks for its status.
   - Find it: `#_r_3s_`
   - Wait: Last response after 893 ms, page drawn after 894 ms
   - Requests: POST /graphql ([swap status]) (200, 868 ms)
   - Leads to: Swap result
50. **Swap result**: click "Close"
   - VetPad can do this after your Proceed: Closes the result
   - Find it: `[role="dialog"] button with the text "Close"`
   - Wait: Page drawn after 206 ms
   - Leads to: Customer page and primary vetting
51. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
52. **Search the line**: type "search" = ‹phone#25:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
53. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 2.9 s, page drawn after 2.9 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.4 s); POST /graphql ([searchCustomerInfoV2]) (200, 1.4 s)
54. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
55. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Loading indicator gone after 1.5 s
   - Requests: GET /account-overview (200, 370 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.4 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 4.2 s); GET /:name/get-token (200, 921 ms); GET /:name/auth/session (200, 923 ms); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 6.7 s)
   - Leads to: Customer page and primary vetting
56. **Other screen**: click "Financial Services"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Financial Services"`
   - Wait: Loading indicator gone after 4.9 s
   - Requests: GET /financials (200, 592 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›) (200, 4.2 s); GET /:name/auth/session (200, 375 ms)
   - Leads to: Customer page and primary vetting
57. **Customer page and primary vetting**: click "M-Shwari"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="tab"] with the text "M-Shwari"`
   - Wait: Last response after 269 ms, page drawn after 561 ms
58. **Search the line**: type "search" = ‹phone#28:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
59. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
60. **Other screen**: click "Yes"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2])). Find out what it does there before you automate it.
   - Find it: `button with the text "Yes"`
   - Wait: The page was still loading after 15 s
   - Requests: GET /account-overview (200, 366 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.7 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 3.8 s)
   - Leads to: Customer page and primary vetting
61. **Customer page and primary vetting**: click "Serial Number: ‹serial#8:xxxx xxxx xxxx xxxx xxxx›"
   - Leave to the agent: Not a clear control
   - Find it: `the value after "Search Results of : ‹phone#28:xxxxxxxxx›"`
62. **Customer page and primary vetting**: click "Serial Number: ‹serial#8:xxxx xxxx xxxx xxxx xxxx›"
   - Leave to the agent: Not a clear control
   - Find it: `the value after "Search Results of : ‹phone#28:xxxxxxxxx›"`
63. **Customer page and primary vetting**: click "Serial Number: ‹serial#8:xxxx xxxx xxxx xxxx xxxx›"
   - Leave to the agent: Not a clear control
   - Find it: `the value after "Search Results of : ‹phone#28:xxxxxxxxx›"`
   - Wait: Nothing changed on the page
64. **Customer page and primary vetting**: copy "Search Results of : ‹phone#28:xxxxxxxxx›" = ‹text#264:7w›
   - VetPad can read this: Copied by hand from "Search Results of : ‹phone#28:xxxxxxxxx›". VetPad can read it there.
   - Find it: `the value after "Search Results of : ‹phone#28:xxxxxxxxx›"`
65. **Search the line**: type "search" = ‹phone#32:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
66. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 5.2 s, page drawn after 5.2 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.5 s); POST /graphql ([searchCustomerInfoV2]) (200, 1.8 s); GET /:name/auth/session (200, 353 ms)
67. **Search the line**: click "Yes"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "Yes"`
   - Wait: Loading indicator gone after 7.1 s
   - Requests: GET /account-overview (200, 353 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.6 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 4.8 s); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 3.7 s); GET /:name/auth/session (200, 369 ms)
   - Leads to: Customer page and primary vetting
68. **Other screen**: click "Financial Services"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Financial Services"`
   - Wait: Loading indicator gone after 3.8 s
   - Requests: GET /:name/get-token (200, 409 ms); GET /financials (200, 454 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›) (200, 3.2 s)
   - Leads to: Customer page and primary vetting
69. **Customer page and primary vetting**: click "M-Shwari"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="tab"] with the text "M-Shwari"`
   - Wait: Page drawn after 5 ms
70. **Customer page and primary vetting**: click "Subscriber Identity Subscriber Identity and ‹name#68:1w› Subscriber Identity Frequently Dialed Numbers(‹name#68:1w›)"
   - Leave to the agent: Not a clear control
   - Find it: `main > div:nth-of-type(1) > div:nth-of-type(3)`
   - Wait: Nothing changed on the page
71. **Customer page and primary vetting**: copy "Activation Date" = ‹text#277:1w›
   - VetPad can read this: Copied by hand from "Activation Date". VetPad can read it there.
   - Find it: `the value after "Activation Date"`
72. **Customer page and primary vetting**: click "Frequently Dialed Numbers(‹name#68:1w›)"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([frequently dialed numbers])). Find out what it does there before you automate it.
   - Find it: `#simple-tab-1`
   - Wait: Loading indicator gone after 1.3 s
   - Requests: GET /:name/get-token (200, 370 ms); POST /graphql ([frequently dialed numbers]) (200, 1.2 s)
73. **Customer page and primary vetting**: click "KCB M-PESA"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="tab"] with the text "KCB M-PESA"`
   - Wait: Page drawn after 5 ms
74. **Customer page and primary vetting**: type "Search MSISDN" = ‹number#137:xxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `div > input`
   - Wait: Nothing changed on the page
75. **Customer page and primary vetting**: click "Account Overview"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#30:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Account Overview"`
   - Wait: The page was still loading after 15 s
   - Requests: GET /account-overview (200, 378 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#30:1w›) (200, 1.4 s)
76. **Other screen**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `div:nth-of-type(1) > div:nth-of-type(2) > div > div > div:nth-of-type(1) > div > img`
77. **Other screen**: type "Calling Number" = ‹phone#31:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
78. **Other screen**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 2.2 s, page drawn after 2.2 s
   - Requests: POST /graphql ([frequently dialed numbers]) (200, 951 ms); POST /graphql ([calling number checks]) (200, 2.1 s)
   - Leads to: Checks on the calling number
79. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_5d_`
   - Wait: Last response after 4.5 s, page drawn after 4.5 s
   - Requests: POST /graphql ([line checks]) (200, 4.5 s)
   - Leads to: Pre-checks on the line to swap
80. **Pre-checks on the line to swap**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_5g_`
   - Wait: Page drawn after 102 ms
   - Leads to: Secondary vetting
81. **Secondary vetting**: click "GSM Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Last response after 258 ms, page drawn after 550 ms
   - Requests: GET /:name/get-token (200, 389 ms)
82. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
   - Wait: Page drawn after 147 ms
83. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
   - Wait: Page drawn after 24 ms
84. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div:nth-of-type(1) > div:nth-of-type(2) > button`
   - Wait: Page drawn after 7 ms
85. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 10 ms
   - Leads to: Enter the new SIMEX
86. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#10:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): VetPad has it as "New SIMEX Serial"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
87. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#289:38w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
88. **Enter the new SIMEX**: click "Proceed"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Last response after 2.1 s, page drawn after 2.1 s
   - Requests: POST /graphql ([send swap]) (200, 2.1 s)
   - Leads to: Swap sent, waiting for its status
89. **Swap sent, waiting for its status**: click "PROCEED"
   - VetPad can do this after your Proceed: The swap was already sent. This only asks for its status.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 13.4 s, page drawn after 13.4 s
   - Requests: POST /graphql ([swap status]) (200, 13.4 s)
   - Leads to: Swap result
90. **Swap result**: click "Close"
   - VetPad can do this after your Proceed: Closes the result
   - Find it: `[role="dialog"] button with the text "Close"`
   - Wait: Page drawn after 208 ms
   - Leads to: Customer page and primary vetting
91. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
92. **Search the line**: type "search" = ‹phone#40:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
93. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
94. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
95. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
96. **Search the line**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
97. **Search the line**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Loading indicator gone after 1.1 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.4 s); POST /graphql ([searchCustomerInfoV2]) (200, 2.9 s); GET /account-overview (200, 338 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.5 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 6.3 s); GET /:name/auth/session (200, 357 ms); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 16.0 s)
   - Leads to: Customer page and primary vetting
98. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Page drawn after 179 ms
99. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `main > div:nth-of-type(1) > div:nth-of-type(2) > div > div > div:nth-of-type(1) > div`
100. **Customer page and primary vetting**: type "Calling Number" = ‹phone#39:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
   - Wait: Last response after 3.7 s, page drawn after 3.7 s
   - Requests: GET /:name/get-token (200, 386 ms); POST /graphql ([frequently dialed numbers]) (200, 3.7 s); GET /:name/auth/session (200, 338 ms)
   - Leads to: Enter the calling number
101. **Enter the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
   - Wait: Last response after 2.7 s, page drawn after 2.7 s
   - Requests: POST /graphql ([calling number checks]) (200, 2.1 s)
   - Leads to: Checks on the calling number
102. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_3a_`
103. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_3d_`
   - Wait: Page drawn after 282 ms
   - Requests: POST /graphql ([line checks]) (200, 4.5 s)
   - Leads to: Secondary vetting
104. **Secondary vetting**: click "GSM Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Last response after 216 ms, page drawn after 555 ms
105. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
106. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
107. **Secondary vetting**: click "M-PESA Balance: Ksh. 0"
   - Leave to the agent: Moves on after checks or vetting. The agent decides that.
   - Find it: `div:nth-of-type(1) > div:nth-of-type(2) > div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1)`
   - Wait: Last response after 267 ms, page drawn after 267 ms
   - Requests: POST /graphql (‹name#55:1w›) (200, 903 ms)
108. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(2) > button`
109. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 12 ms
   - Leads to: Enter the new SIMEX
110. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#12:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): VetPad has it as "New SIMEX Serial"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
111. **Enter the new SIMEX**: click "Enter your Comments"
   - Leave to the agent: Not a clear control
   - Find it: `form > div:nth-of-type(1) > div:nth-of-type(2) > div`
   - Wait: Nothing changed on the page
112. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#322:27w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
113. **Enter the new SIMEX**: click "Proceed"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "Proceed"`
114. **Enter the new SIMEX**: click "Cancel PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `div:nth-of-type(5) > div:nth-of-type(3) > div > div > div > div > div > div:nth-of-type(2)`
115. **Enter the new SIMEX**: click "PROCEED"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "PROCEED"`
116. **Enter the new SIMEX**: click "Close"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([send swap])). Find out what it does there before you automate it.
   - Find it: `[role="dialog"] button with the text "Close"`
   - Wait: Page drawn after 217 ms
   - Requests: POST /graphql ([send swap]) (200, 2.3 s); POST /graphql ([swap status]) (200, 11.2 s)
   - Leads to: Customer page and primary vetting
117. **Search the line**: type "search" = ‹phone#41:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): The same value was already in POST /graphql ([searchCustomerInfoV2]) → [].data.searchCustomerInfoV2.customerLines[].msisdn
   - Find it: `input[name="search"]`
118. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
119. **Search the line**: click "SM Line Owner: ‹text#306:3w› ‹name#25:9w› Yes No"
   - Leave to the agent: Not a clear control
   - Find it: `#main-component > div:nth-of-type(2) > div:nth-of-type(2) > div:nth-of-type(2) > div > div > div > div > div`
120. **Search the line**: click "Yes"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "Yes"`
   - Wait: The page was still loading after 15 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.4 s); POST /graphql ([searchCustomerInfoV2]) (200, 2.7 s); GET /account-overview (200, 378 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 3.0 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 3.9 s)
   - Leads to: Customer page and primary vetting
121. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `div:nth-of-type(1) > div:nth-of-type(2) > div > div > div:nth-of-type(1) > div > img`
122. **Customer page and primary vetting**: type "Calling Number" = ‹phone#39:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
123. **Customer page and primary vetting**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_2l_`
   - Wait: Last response after 2.3 s, page drawn after 2.3 s
   - Requests: POST /graphql ([frequently dialed numbers]) (200, 2.4 s); POST /graphql ([calling number checks]) (200, 2.2 s)
   - Leads to: Checks on the calling number
124. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_2p_`
   - Wait: Last response after 4.5 s, page drawn after 4.5 s
   - Requests: POST /graphql ([line checks]) (200, 4.5 s)
   - Leads to: Pre-checks on the line to swap
125. **Pre-checks on the line to swap**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_2s_`
   - Wait: Page drawn after 324 ms
   - Leads to: Secondary vetting
126. **Secondary vetting**: click "GSM Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Page drawn after 19 ms
127. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
   - Wait: Page drawn after 4 ms
128. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
   - Wait: Last response after 869 ms, page drawn after 869 ms
   - Requests: POST /graphql (‹name#55:1w›) (200, 837 ms)
129. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(2) > button`
   - Wait: Page drawn after 6 ms
130. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 12 ms
   - Leads to: Enter the new SIMEX
131. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#14:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): VetPad has it as "New SIMEX Serial"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
132. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#338:16w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
133. **Enter the new SIMEX**: click "close"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="dialog"] button[aria-label="close"]`
   - Wait: Page drawn after 219 ms
   - Leads to: Customer page and primary vetting
134. **Customer page and primary vetting**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Nothing changed on the page
135. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `main > div:nth-of-type(1) > div:nth-of-type(2) > div > div > div:nth-of-type(1) > div`
136. **Customer page and primary vetting**: type "Calling Number" = ‹phone#39:xxxxxxxxx›
   - Already automated: An extension already does this
   - Find it: `[role="dialog"] input[name="calling_number"]`
137. **Customer page and primary vetting**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_3k_`
   - Wait: Last response after 2.4 s, page drawn after 2.4 s
   - Requests: POST /graphql ([frequently dialed numbers]) (200, 2.0 s); POST /graphql ([calling number checks]) (200, 2.4 s)
   - Leads to: Checks on the calling number
138. **Checks on the calling number**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_3o_`
   - Wait: Last response after 4.7 s, page drawn after 4.7 s
   - Requests: POST /graphql ([line checks]) (200, 4.6 s)
   - Leads to: Pre-checks on the line to swap
139. **Pre-checks on the line to swap**: click "PROCEED"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `#_r_3r_`
   - Wait: Page drawn after 238 ms
   - Leads to: Secondary vetting
140. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: Moves on after checks or vetting. The agent decides that.
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
141. **Secondary vetting**: click "GSM Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "GSM Details"`
   - Wait: Page drawn after 12 ms
142. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div > div:nth-of-type(2) > button`
   - Wait: Page drawn after 132 ms
143. **Secondary vetting**: click "M-PESA Details"
   - VetPad can click this: Only opens a vetting category
   - Find it: `[role="dialog"] [role="button"] with the text "M-PESA Details"`
   - Wait: Page drawn after 18 ms
144. **Secondary vetting**: click "an icon without text"
   - Leave to the agent: You mark whether the customer answered correctly.
   - Find it: `div:nth-of-type(2) > div > div:nth-of-type(1) > div:nth-of-type(1) > div:nth-of-type(2) > button`
   - Wait: Page drawn after 7 ms
145. **Secondary vetting**: click "Proceed"
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Page drawn after 6 ms
   - Leads to: Enter the new SIMEX
146. **Enter the new SIMEX**: type "SIMEX Serial Number (Required)" = ‹serial#14:xxxxxxxxxxxxxxxxxxxx›
   - VetPad can fill this (sw_simex): The same value was already in typed earlier in "SIMEX Serial Number (Required)"
   - Find it: `[role="dialog"] input[name="imsiSerial"]`
   - Wait: Nothing changed on the page
147. **Enter the new SIMEX**: type "Enter your Comments" = ‹text#340:27w›
   - VetPad can fill this: VetPad has it as "the note"
   - Find it: `[role="dialog"] textarea[name="comments"]`
   - Wait: Nothing changed on the page
148. **Enter the new SIMEX**: click "Proceed"
   - VetPad can do this after your Proceed: Sends the swap. The agent already decided this with Proceed on secondary vetting. Only click it when the line on screen is the line in VetPad and the serial is complete.
   - Find it: `[role="dialog"] button with the text "Proceed"`
   - Wait: Last response after 2.8 s, page drawn after 2.8 s
   - Requests: POST /graphql ([send swap]) (200, 2.8 s)
   - Leads to: Swap sent, waiting for its status
149. **Swap sent, waiting for its status**: click "Success SIM Swap request has been received and will be processed. Proceed to check status."
   - Leave to the agent: A decision, or it changes the line. Leave this click to the agent.
   - Find it: `div:nth-of-type(5) > div:nth-of-type(3) > div > div`
150. **Swap sent, waiting for its status**: click "PROCEED"
   - VetPad can do this after your Proceed: The swap was already sent. This only asks for its status.
   - Find it: `#_r_4h_`
151. **Swap sent, waiting for its status**: click "an icon without text"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([swap status])). Find out what it does there before you automate it.
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Last response after 10.0 s, page drawn after 10.0 s
   - Requests: POST /graphql ([swap status]) (200, 11.3 s)
   - Leads to: Swap result
152. **Swap result**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
153. **Search the line**: type "search" = ‹phone#51:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
154. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 4.2 s, page drawn after 4.2 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.3 s); POST /graphql ([searchCustomerInfoV2]) (200, 1.9 s)
155. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
156. **Search the line**: type "search" = ‹phone#56:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): The same value was already in Hodari box #hodari-calling-number
   - Find it: `input[name="search"]`
157. **Search the line**: click "SEARCH"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "SEARCH"`
158. **Search the line**: click "Yes"
   - VetPad can click this: Only changes what is visible
   - Find it: `button with the text "Yes"`
159. **Search the line**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
160. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Nothing changed on the page
161. **Search the line**: type "search" = ‹phone#60:xxxxxxxxx›
   - VetPad can fill this (sw_msisdn): VetPad has it as "Line to Swap"
   - Find it: `input[name="search"]`
162. **Search the line**: click "SEARCH"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "SEARCH"`
   - Wait: Last response after 5.8 s, page drawn after 5.8 s
   - Requests: POST /graphql ([searchCustomerInfoV2]) (200, 1.5 s); GET /:name/auth/session (200, 438 ms); POST /graphql ([searchCustomerInfoV2]) (200, 4.0 s)
163. **Search the line**: click "Yes"
   - VetPad can click this: Only opens or loads information
   - Find it: `button with the text "Yes"`
   - Wait: Loading indicator gone after 8.7 s
   - Requests: GET /account-overview (200, 372 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + [searchCustomerInfoV2]) (200, 1.3 s); POST /graphql (‹name#30:1w› + ‹name#31:1w› + ‹name#32:1w›) (200, 5.0 s); GET /:name/auth/session (200, 411 ms); POST /graphql (‹name#33:1w› + ‹name#34:1w› + ‹name#35:1w›) (200, 5.8 s)
   - Leads to: Customer page and primary vetting
164. **Customer page and primary vetting**: click "Send to Notepad"
   - Already automated: An extension already does this
   - Find it: `#vpad-send-to-notepad`
   - Wait: Nothing changed on the page
165. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
166. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
167. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
168. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
169. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
170. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
171. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > gc-‹text#1:1w›-widget`
   - Wait: Last response after 355 ms, page drawn after 355 ms
   - Requests: GET /:name/get-token (200, 501 ms)
172. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
173. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
174. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
175. **Customer page and primary vetting**: click "an icon without text"
   - Leave to the agent: Not a clear control
   - Find it: `html > quick-hlr-root`
   - Wait: Nothing changed on the page
176. **Customer page and primary vetting**: click "Financial Services"
   - Leave to the agent: Sends data to View 360 (POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›)). Find out what it does there before you automate it.
   - Find it: `[role="button"] with the text "Financial Services"`
   - Wait: Loading indicator gone after 4.2 s
   - Requests: GET /:name/get-token (200, 361 ms); GET /financials (200, 376 ms); POST /graphql ([SIM PIN and PUK] + ‹name#5:1w› + ‹name#6:1w›) (200, 3.7 s)
177. **Customer page and primary vetting**: click "M-Shwari"
   - VetPad can click this: Only changes what is visible
   - Find it: `[role="tab"] with the text "M-Shwari"`
   - Wait: Page drawn after 4 ms

## VetPad items it could start reading
- **Airtime Balance** (sw_airtime_bal): `value after "Airtime Balance:"`

## Pass or fail checks it could read
- **Swapped <72h** (sw_call_72h), Checks on the calling number: `the icon after "Line Has Not Been Swapped In The Last 72 Hours"` = always passed
- **Not Active on IN-Data** (sw_call_inactive), Checks on the calling number: `the icon after "Line Is Active"` = always passed
- **Fraud Location** (sw_call_fraud), Checks on the calling number: `the icon after "Line Is Not In Fraud Location"` = always passed
- **2 Swaps/24h** (sw_call_2swaps), Checks on the calling number: `the icon after "Line Has Not Reached Swap Limit For Others"` = always passed
- **High alert on the calling number (SAKA: carry on with the swap)** (no chip in VetPad), Checks on the calling number: `the icon after "Customer Is Not High Alert"` = always passed
- **Whitelisted** (swap_whitelist), Pre-checks on the line to swap: `the icon after "Line Is Not Self Whitelisted"` = always passed
- **Golden Number** (swap_golden), Pre-checks on the line to swap: `the icon after "Number Is Not Golden"` = always passed
- **AON <2d** (swap_aon_2d), Pre-checks on the line to swap: `the icon after "Line Has At Least 24 Hours On Network"` = always passed **View 360 passes a line after 24 hours, SAKA asks for 2 days. Use the activation date, not this check.**
- **High Alert** (swap_high_alert), Pre-checks on the line to swap: `the icon after "Customer Is Not High Alert"` = always passed
- **Roaming** (swap_roam), Pre-checks on the line to swap: `the icon after "Line Is Not Roaming"` = always passed
- **Fraud Location** (swap_fraud_loc), Pre-checks on the line to swap: `the icon after "Line Is Not In Fraud Location"` = always passed
- **Pooled or deleted** (swap_pooled), Pre-checks on the line to swap: `the icon after "Line Is Active"` = always passed
- **IPRS check** (no chip in VetPad), Pre-checks on the line to swap: `the icon after "Customer Is Iprs Verified"` = always passed
- **Regulated account** (no chip in VetPad), Pre-checks on the line to swap: `the icon after "Account Is Not Regulated"` = always passed

## What VetPad relies on today
- Found on 71 of 71 screens: p "Search Results of: <number>"
- Found on 71 of 71 screens: "Bio Card"
- Found on 71 of 71 screens: "ID Number"
- Found on 71 of 71 screens: "D.O.B"
- Found on 64 of 71 screens: "Activation Date"
- Found on 48 of 71 screens: "M-PESA Details"
- Found on 46 of 71 screens: "M-PESA Personal Balance"
- Found on 23 of 71 screens: tab "Fuliza"
- Found on 23 of 71 screens: tab "M-Shwari"
- Found on 23 of 71 screens: tab "KCB..."
- Found on 71 of 71 screens: tab "Frequently Dialed..."
- Found on 71 of 71 screens: button "View All"
- Found on 3 of 3 screens: [role="dialog"] input[name="calling_number"]

## Not seen in this recording
- Stages: none
- Items: M-PESA self-transactions, Last Bundle Purchase, Active Bundle Plan, Storo Target
- Checks: AON <30d, Roaming, Barring/Divert, Corporate postpaid, Line ON or OFF

## Time
- Search the line: 870.6 s
- Customer page and primary vetting: 2328.9 s
- Enter the calling number: 9.8 s
- Checks on the calling number: 37.1 s
- Pre-checks on the line to swap: 25.5 s
- Secondary vetting: 74.2 s
- Enter the new SIMEX: 111.9 s
- Swap sent, waiting for its status: 42.7 s
- Swap result: 89.9 s
- Away from View 360: 104 times, 2628.0 s

## Data requests
- `GET /financials`: 5 times, slowest 592 ms
- `POST /graphql: [SIM PIN and PUK]`: 18 times, slowest 7.5 s. Sends: msisdn. Returns: [SIM PIN and PUK].pin1, [SIM PIN and PUK].pin2, [SIM PIN and PUK].puk1, [SIM PIN and PUK].puk2, [SIM PIN and PUK].serialNumber
- `POST /graphql: ‹name#5:1w›`: 17 times, slowest 7.5 s. Sends: searchQuery. Returns: errors[], errors[].message, errors[].locations[], errors[].locations[].line, errors[].locations[].column, errors[].path[], errors[].extensions.code, errors[].extensions.customerMessage, errors[].extensions.responseCode, errors[].extensions.requestRefId, errors[].extensions.‹name#69:1w›.status, ‹name#5:1w›, ‹name#5:1w›.devicePlatform, ‹name#5:1w›.deviceModel, ‹name#5:1w›.installedVersion, ‹name#5:1w›.latestVersion, ‹name#5:1w›.appStatus, ‹name#5:1w›.firstLoginAt, ‹name#5:1w›.lastUpdatedAt, ‹name#5:1w›.lastAuthEventType, ‹name#5:1w›.lastAuthEventAt
- `POST /graphql: ‹name#6:1w›`: 5 times, slowest 7.5 s. Sends: msisdn, queryType
- `POST /graphql: [frequently dialed numbers]`: 7 times, slowest 3.7 s. Sends: searchQuery. Returns: [frequently dialed numbers][], [frequently dialed numbers][].msisdn, [frequently dialed numbers][].count
- `POST /graphql: [calling number checks]`: 6 times, slowest 2.4 s. Sends: msisdn, searchQuery. Returns: [calling number checks].performedChecks, [calling number checks].passedChecks, [calling number checks].checkList[], [calling number checks].checkList[].‹name#69:1w›, [calling number checks].checkList[].value, [calling number checks].allowedVerificationMethods, [calling number checks].swapJourney, [calling number checks].ssnID, [calling number checks].keyComment
- `POST /graphql: [line checks]`: 6 times, slowest 4.6 s. Sends: msisdn, journeyRole. Returns: [line checks].performedChecks, [line checks].passedChecks, [line checks].checkList[], [line checks].checkList[].‹name#69:1w›, [line checks].checkList[].value, [line checks].allowedVerificationMethods[], [line checks].swapJourney, [line checks].isBiometricAllowed, [line checks].ssnID, [line checks].keyComment
- `POST /graphql: [send swap]`: 5 times, slowest 2.8 s. Sends: msisdn, docType, docNumber, docSerial, simexSerial, comments, documents, hasPassedBiometrics
- `POST /graphql: [swap status]`: 5 times, slowest 13.4 s. Sends: msisdn. Returns: [swap status].status, [swap status].message
- `POST /graphql: ‹name#15:1w›`: 11 times, slowest 8.7 s. Sends: service
- `POST /graphql: ‹name#16:1w›`: 11 times, slowest 8.7 s
- `POST /graphql: ‹name#17:1w›`: 10 times, slowest 8.7 s
- `POST /graphql: [searchCustomerInfoV2]`: 47 times, slowest 4.2 s. Sends: searchQuery, queryType, include, agentType. Returns: searchCustomerInfoV2.firstName, searchCustomerInfoV2.middleName, searchCustomerInfoV2.lastName, searchCustomerInfoV2.docType, searchCustomerInfoV2.docId, searchCustomerInfoV2.customerInfo.firstName, searchCustomerInfoV2.customerInfo.middleName, searchCustomerInfoV2.customerInfo.lastName, searchCustomerInfoV2.customerInfo.gender, searchCustomerInfoV2.customerInfo.docType, searchCustomerInfoV2.customerInfo.docId, searchCustomerInfoV2.customerInfo.docSerial, searchCustomerInfoV2.customerInfo.docExpiryDate, searchCustomerInfoV2.customerInfo.city, searchCustomerInfoV2.customerInfo.minorStatus, searchCustomerInfoV2.customerInfo.minorDocId, searchCustomerInfoV2.customerInfo.mpesaStatus, searchCustomerInfoV2.customerInfo.lastUpdated, searchCustomerInfoV2.customerInfo.dateOfBirth, searchCustomerInfoV2.customerInfo.nationality, searchCustomerInfoV2.customerInfo.customerType, searchCustomerInfoV2.customerInfo.kycStatus, searchCustomerInfoV2.customerInfo.primaryLine, searchCustomerInfoV2.customerInfo.alternativeLines[], searchCustomerInfoV2.customerInfo.address, searchCustomerInfoV2.customerInfo.email, searchCustomerInfoV2.customerInfo.jobTitle, searchCustomerInfoV2.customerInfo.prefferedLanguage, searchCustomerInfoV2.customerInfo.ageOnNetwork, searchCustomerInfoV2.customerLines[], searchCustomerInfoV2.customerLines[].msisdn, searchCustomerInfoV2.customerLines[].activationTime, searchCustomerInfoV2.customerLines[].registrationDate, searchCustomerInfoV2.customerLines[].ageOnNetwork, searchCustomerInfoV2.customerLines[].paymentMode, searchCustomerInfoV2.customerLines[].pricingPlan, searchCustomerInfoV2.customerLines[].fraudFlag, searchCustomerInfoV2.customerLines[].status, searchCustomerInfoV2.customerLines[].statusReason, searchCustomerInfoV2.customerLines[].dataManagerStatus
- `GET /account-overview`: 12 times, slowest 378 ms
- `POST /graphql: ‹name#30:1w›`: 12 times, slowest 7.8 s. Sends: searchQuery. Returns: errors[], errors[].message, errors[].locations[], errors[].locations[].line, errors[].locations[].column, errors[].path[], errors[].extensions.code, errors[].extensions.customerMessage, errors[].extensions.responseCode, errors[].extensions.requestRefId, errors[].extensions.‹name#69:1w›.status, ‹name#30:1w›
- `POST /graphql: ‹name#31:1w›`: 11 times, slowest 7.8 s. Sends: searchQuery
- `POST /graphql: ‹name#32:1w›`: 11 times, slowest 7.8 s. Sends: msisdn
- `POST /graphql: ‹name#33:1w›`: 11 times, slowest 16.1 s. Sends: searchQuery. Returns: errors[], errors[].message, errors[].locations[], errors[].locations[].line, errors[].locations[].column, errors[].path[], errors[].extensions.code, errors[].extensions.‹name#69:1w›.status, ‹name#33:1w›
- `POST /graphql: ‹name#34:1w›`: 11 times, slowest 16.1 s. Sends: searchQuery. Returns: errors[], errors[].message, errors[].locations[], errors[].locations[].line, errors[].locations[].column, errors[].path[], errors[].extensions.code, errors[].extensions.‹name#69:1w›.status, ‹name#34:1w›
- `POST /graphql: ‹name#35:1w›`: 11 times, slowest 16.1 s. Sends: searchQuery. Returns: errors[], errors[].message, errors[].locations[], errors[].locations[].line, errors[].locations[].column, errors[].path[], errors[].extensions.code, ‹name#35:1w›
- `POST /graphql: ‹name#36:1w›`: 1 times, slowest 2.1 s. Returns: ‹name#36:1w›[], ‹name#36:1w›[].id, ‹name#36:1w›[].name, ‹name#36:1w›[].message
- `POST /graphql: ‹name#41:1w›`: 2 times, slowest 6.2 s. Returns: me.sub, me.name, me.given_name, me.family_name, me.email, me.username, me.phone_number, me.primaryRole.id, me.primaryRole.name, me.roles[], me.roles[].id, me.roles[].name, me.permissions[]
- `POST /graphql: ‹name#55:1w›`: 3 times, slowest 1.1 s. Sends: searchQuery. Returns: ‹name#55:1w›.fuliza.firstName, ‹name#55:1w›.fuliza.middleName, ‹name#55:1w›.fuliza.lastName, ‹name#55:1w›.fuliza.maximumLoanLimit, ‹name#55:1w›.fuliza.availableLoanLimit, ‹name#55:1w›.fuliza.currentLoanAmount, ‹name#55:1w›.fuliza.currentLoanDueDate, ‹name#55:1w›.fuliza.principalAmount, ‹name#55:1w›.fuliza.interestAmount, ‹name#55:1w›.fuliza.penaltyAmount, ‹name#55:1w›.fuliza.facilityFee, ‹name#55:1w›.fuliza.currency, ‹name#55:1w›.fuliza.optInDate, ‹name#55:1w›.fuliza.crbStatus, ‹name#55:1w›.fuliza.message, ‹name#55:1w›.‹name#57:1w›.maximumLoanLimit, ‹name#55:1w›.‹name#57:1w›.availableLoanLimit, ‹name#55:1w›.‹name#57:1w›.currentLoanAmount, ‹name#55:1w›.‹name#57:1w›.currentLoanDueDate, ‹name#55:1w›.‹name#57:1w›.savingsAccountBalance, ‹name#55:1w›.‹name#57:1w›.fixedSavingsBalance, ‹name#55:1w›.‹name#57:1w›.fixedSavingsMaturityDate, ‹name#55:1w›.‹name#57:1w›.targetSavingsBalance, ‹name#55:1w›.‹name#57:1w›.targetSavingsMaturityDate, ‹name#55:1w›.‹name#57:1w›.loanRestricEndDate, ‹name#55:1w›.‹name#57:1w›.message, ‹name#55:1w›.‹name#58:1w›.maximumLoanLimit, ‹name#55:1w›.‹name#58:1w›.availableLoanLimit, ‹name#55:1w›.‹name#58:1w›.currentLoanAmount, ‹name#55:1w›.‹name#58:1w›.currentLoanDueDate, ‹name#55:1w›.‹name#58:1w›.savingsAccountBalance, ‹name#55:1w›.‹name#58:1w›.lockSavingsBalance, ‹name#55:1w›.‹name#58:1w›.lockSavingsTargetAmount, ‹name#55:1w›.‹name#58:1w›.lockSavingsTargetMaturityDate, ‹name#55:1w›.‹name#58:1w›.lockSavingsPercent, ‹name#55:1w›.‹name#58:1w›.totalBalance, ‹name#55:1w›.‹name#58:1w›.totalCostAmount, ‹name#55:1w›.‹name#58:1w›.totalCostPercent, ‹name#55:1w›.‹name#58:1w›.facilityFee, ‹name#55:1w›.‹name#58:1w›.exciseDuty
- `POST /graphql: ‹name#70:1w›`: 1 times, slowest 19.4 s. Sends: searchQuery, includeSubtypes, pageNo, pageSize
- `POST /graphql: ‹name#71:1w›`: 1 times, slowest 19.4 s. Sends: searchQuery, id
- `POST /graphql: ‹name#72:1w›`: 1 times, slowest 19.4 s. Sends: identifierType, identifierValue
