'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Lang = 'en' | 'km';
type Vars = Record<string, string | number | undefined | null>;

const STORAGE_KEY = 'rms.lang';
let activeLangMemory: Lang = 'en';

export function getActiveLang(): Lang {
  return activeLangMemory;
}

const KM: Record<string, string> = {
  // Brand & Navigation
  'Waiter Tablet': 'ឧបករណ៍អ្នកបម្រើ',
  'Floor Plan': 'ប្លង់តុ',
  'Order Entry': 'ដាក់ការកុម្ម៉ង់',
  'Kitchen Queue': 'ជួរផ្ទះបាយ',
  'Back Office': 'ការិយាល័យគ្រប់គ្រង',
  'Live': 'ភ្ជាប់ផ្ទាល់',
  'Demo Mode': 'សាកល្បង',
  'Enter Fullscreen': 'បើកពេញអេក្រង់',
  'Exit Fullscreen': 'ចាកចេញពីពេញអេក្រង់',
  'Sync from RMS-BMC': 'ធ្វើសមកាលកម្មពី RMS-BMC',
  'Checking RMS-BMC session...': 'កំពុងពិនិត្យសម័យ RMS-BMC...',

  // Staff Sign-In & Switch Modal
  'Staff Terminal': 'ស្ថានីយបុគ្គលិក',
  'Staff Sign In': 'ចូលប្រើបុគ្គលិក',
  'Staff Sign-In & Waiter Switch': 'ចូលប្រើ និងប្តូរអ្នកបម្រើ',
  'Sign in with your RMS-BMC staff account to open floor tables, take orders, and track kitchen pass tickets.':
    'ចូលប្រើដោយគណនីបុគ្គលិក RMS-BMC ដើម្បីបើកតុ ដាក់ការកុម្ម៉ង់ និងតាមដានប័ណ្ណផ្ទះបាយ។',
  'Quick Fill (.demo_credential)': 'បំពេញរហ័ស (.demo_credential)',
  'Preset Accounts (.demo_credential)': 'គណនីសាកល្បង (.demo_credential)',
  'Preview Offline Demo Mode': 'សាកល្បងដោយគ្មានអ៊ីនធឺណិត',
  'Offline Demo': 'សាកល្បង',
  'Username + PIN': 'ឈ្មោះអ្នកប្រើ + PIN',
  'Username + Password': 'ឈ្មោះអ្នកប្រើ + ពាក្យសម្ងាត់',
  'Username': 'ឈ្មោះអ្នកប្រើប្រាស់',
  'Password': 'ពាក្យសម្ងាត់',
  'Enter 4-Digit Personal PIN': 'បញ្ចូលលេខ PIN ៤ ខ្ទង់',
  'Enter 4-Digit PIN': 'បញ្ចូលលេខ PIN ៤ ខ្ទង់',
  'Clear': 'សម្អាត',
  'Backspace': 'លុប',
  'Sign In with PIN': 'ចូលប្រើដោយ PIN',
  'Connect with PIN': 'ភ្ជាប់ដោយ PIN',
  'Sign In with Password': 'ចូលប្រើដោយពាក្យសម្ងាត់',
  'Signing In...': 'កំពុងចូលប្រើ...',
  'Sign Out to Staff Sign-In': 'ចាកចេញទៅទំព័រចូលប្រើ',
  'Back to Staff Sign-In': 'ត្រឡប់ទៅទំព័រចូលប្រើ',
  'Password only': 'ប្រើពាក្យសម្ងាត់ប៉ុណ្ណោះ',
  'Tap an account to pre-fill Live Sign-In, or choose Offline Demo to preview with local sample data.':
    'ចុចលើគណនីដើម្បីបំពេញ ឬជ្រើស សាកល្បង ដើម្បីមើលទិន្នន័យគំរូ។',
  'Enter your RMS-BMC username.': 'សូមបញ្ចូលឈ្មោះអ្នកប្រើ RMS-BMC។',
  'Enter your RMS-BMC username first.': 'សូមបញ្ចូលឈ្មោះអ្នកប្រើ RMS-BMC ជាមុនសិន។',
  'Enter a 4-digit PIN.': 'សូមបញ្ចូលលេខ PIN ៤ ខ្ទង់។',
  'Enter both username and password.': 'សូមបញ្ចូលឈ្មោះអ្នកប្រើ និងពាក្យសម្ងាត់។',
  'Enter your RMS-BMC password': 'បញ្ចូលពាក្យសម្ងាត់ RMS-BMC',
  'PIN login failed.': 'ការចូលដោយ PIN បរាជ័យ។',
  'Sign-in failed.': 'ការចូលប្រើបរាជ័យ។',

  // Floor Plan
  'Dining Room Floor Plan': 'ប្លង់តុក្នុងហាង',
  'Active Covers': 'ចំនួនភ្ញៀវសរុប',
  'Available Tables': 'តុទំនេរ',
  'Ready at Pass': 'រួចរាល់សម្រាប់បម្រើ',
  'Open Checks': 'វិក្កយបត្របើក',
  'All Zones': 'គ្រប់ផ្នែក',
  'My Section': 'ផ្នែករបស់ខ្ញុំ',
  'Show All Tables': 'បង្ហាញតុទាំងអស់',
  'No tables match the current zone filter.': 'មិនមានតុត្រូវនឹងតម្រងផ្នែកនេះទេ។',
  'No tables returned from RMS-BMC': 'មិនមានតុពី RMS-BMC ទេ',
  'Seed demo tables or configure dining areas in the Back Office.':
    'សូមបន្ថែមតុ ឬកំណត់ផ្នែកអង្គុយនៅការិយាល័យ។',
  'Available': 'ទំនេរ',
  'Reserved': 'បានកក់',
  'Cleaning': 'កំពុងសម្អាត',
  'Seated': 'អង្គុយរួច',
  'Preparing': 'កំពុងរៀបចំ',
  'Ready to Serve': 'រួចរាល់សម្រាប់បម្រើ',
  'Served': 'បានបម្រើ',
  'Awaiting Payment': 'រង់ចាំការទូទាត់',
  'Out of Service': 'បិទបម្រើ',
  'Unavailable': 'មិនមាន',
  'Open': 'ទំនេរ',
  'Assigned': 'បានចាត់តាំង',
  'Table {num}': 'តុ {num}',
  'Max {count} guests': 'អតិបរមា {count} ភ្ញៀវ',
  'Party Size': 'ចំនួនភ្ញៀវ',
  'Seat {count} Guests & Start Order': 'អង្គុយ {count} ភ្ញៀវ និងចាប់ផ្តើមកុម្ម៉ង់',
  'Table is ready for guests. Choose party size to seat and open its dining order.':
    'តុនេះរួចរាល់សម្រាប់ភ្ញៀវ។ ជ្រើសចំនួនភ្ញៀវដើម្បីអង្គុយ និងបើកការកុម្ម៉ង់។',
  'Assigned Staff': 'បុគ្គលិកទទួលបន្ទុក',
  'Party & Seated': 'ភ្ញៀវ និងម៉ោងអង្គុយ',
  '{count} guests': '{count} ភ្ញៀវ',
  'Active Check': 'ការកុម្ម៉ង់សកម្ម',
  'Order #{no}': 'ការកុម្ម៉ង់ #{no}',
  '{count} fired tickets': '{count} ប័ណ្ណបានបញ្ជូន',
  '{count} fired ticket': '{count} ប័ណ្ណបានបញ្ជូន',
  'Guests seated — no items ordered yet.': 'ភ្ញៀវបានអង្គុយ — មិនទាន់មានមុខម្ហូបកុម្ម៉ង់ទេ។',
  'Unsent draft · Seat {seat}': 'ព្រាងមិនទាន់បញ្ជូន · កៅអី {seat}',
  'Seat {seat}': 'កៅអី {seat}',
  'Order Total': 'សរុបការកុម្ម៉ង់',
  'Table Subtotal': 'សរុបបណ្តោះអាសន្ន',
  'Continue Draft ({count})': 'បន្តព្រាង ({count})',
  'Add Food & Drinks': 'បន្ថែមម្ហូប និងភេសជ្ជៈ',
  'Request Bill': 'ស្នើវិក្កយបត្រ',
  'Clear & Close': 'សម្អាត និងបិទតុ',
  'Marked out of service:': 'ត្រូវបានបិទបម្រើ៖',

  // Order Entry
  'Table': 'តុ',
  'Seat': 'កៅអី',
  'Search dish, ខ្មែរ, or code...': 'ស្វែងរកមុខម្ហូប ឬកូដ...',
  'All': 'ទាំងអស់',
  'No tables available for order entry': 'មិនមានតុសម្រាប់ដាក់ការកុម្ម៉ង់ទេ',
  'Add to S{seat}': 'បន្ថែម កៅអី S{seat}',
  '86 Sold Out': 'អស់ស្តុក (86)',
  'Show photos': 'បង្ហាញរូបថត',
  'Hide photos': 'លាក់រូបថត',
  '{count} sizes': '{count} ទំហំ',
  '{min} min prep': '{min} នាទីរៀបចំ',
  'Option required': 'ត្រូវជ្រើសជម្រើស',
  '{table} Ticket': 'ប័ណ្ណតុ {table}',
  'No unsent items in draft': 'មិនមានមុខម្ហូបព្រាងទេ',
  'Tap dishes to add to Seat {seat}, or use the sliders icon for variants, modifiers, and kitchen notes.':
    'ចុចលើមុខម្ហូបដើម្បីបន្ថែមទៅកៅអី {seat} ឬចុចរូបតំណាងកំណត់សម្រាប់ទំហំ ជម្រើសបន្ថែម និងកំណត់ចំណាំ។',
  'Drinks': 'ភេសជ្ជៈ',
  'Starters': 'ម្ហូបបើកឆាក',
  'Mains': 'ម្ហូបចម្បង',
  'Sides': 'ម្ហូបបន្ទាប់បន្សំ',
  'Desserts': 'បង្អែម',
  'Hold course': 'ផ្អាកបញ្ជូន',
  'Hold': 'ផ្អាក',
  'Held': 'បានផ្អាក',
  'Note:': 'កំណត់ចំណាំ៖',
  'Sent Check (#{no} · {status})': 'បានបញ្ជូន (#{no} · {status})',
  'Already Sent ({count})': 'បានបញ្ជូនរួច ({count})',
  'Draft Subtotal': 'សរុបព្រាង',
  'Est. Tax ({rate}%)': 'ពន្ធប៉ាន់ស្មាន ({rate}%)',
  'Est. Service ({rate}%)': 'ថ្លៃសេវាប៉ាន់ស្មាន ({rate}%)',
  'Draft Total': 'សរុបព្រាង',
  'Server Check Total': 'សរុបពីប្រព័ន្ធ',
  'Sending to Kitchen...': 'កំពុងបញ្ជូនទៅផ្ទះបាយ...',
  'Fire Order to Kitchen': 'បញ្ជូនការកុម្ម៉ង់ទៅផ្ទះបាយ',
  'Sent {count} item(s) for {table} to kitchen': 'បានបញ្ជូន {count} មុខសម្រាប់តុ {table} ទៅផ្ទះបាយ',

  // Modifier Modal
  'Portion / Variant': 'ទំហំ / ប្រភេទ',
  'Required · Choose 1': 'តម្រូវឱ្យជ្រើស · ១',
  'Required · Min {min}': 'តម្រូវ · យ៉ាងតិច {min}',
  'Optional': 'ជម្រើសបន្ថែម',
  'Optional · Max {max}': 'ជម្រើសបន្ថែម · អតិបរមា {max}',
  'Seat Assignment': 'កំណត់កៅអី',
  'Course Timing': 'លំដាប់ម្ហូប',
  'Kitchen Preparation Note': 'កំណត់ចំណាំសម្រាប់ផ្ទះបាយ',
  'Holding Course (Fire Later)': 'ផ្អាកសិន (បញ្ជូនពេលក្រោយ)',
  'Fire Immediately': 'បញ្ជូនភ្លាមៗ',
  'Allergies, pacing instructions, or plating notes...':
    'អាលែហ្ស៊ី ការរៀបចំ ឬកំណត់ចំណាំផ្សេងៗ...',
  'Add to Ticket': 'បន្ថែមទៅប័ណ្ណ',
  'Select {group}': 'ជ្រើស {group}',
  'Sauce on side': 'ទឹកជ្រលក់ដាក់ដោយឡែក',
  'Allergy — check kitchen': 'អាលែហ្ស៊ី — ពិនិត្យផ្ទះបាយ',
  'No garnish': 'មិនដាក់គ្រឿងតុបតែង',
  'Share plate': 'ចានចែកគ្នា',
  'Extra hot': 'ក្តៅខ្លាំង',

  // Kitchen Queue
  'Kitchen Pass & Active Tickets': 'បញ្ជរផ្ទះបាយ និងប័ណ្ណសកម្ម',
  '{ready} ready for pickup · {preparing} active on kitchen line · {total} open tickets':
    '{ready} រួចរាល់ · {preparing} កំពុងចម្អិន · {total} ប័ណ្ណបើក',
  'All Tickets': 'គ្រប់ប័ណ្ណ',
  'Queued': 'ក្នុងជួរ',
  'Ready': 'រួចរាល់',
  'No kitchen tickets in this stage': 'មិនមានប័ណ្ណផ្ទះបាយក្នុងដំណាក់កាលនេះទេ',
  'Fire an order from Order Entry to send tickets to kitchen stations.':
    'បញ្ជូនការកុម្ម៉ង់ពីទំព័រដាក់ការកុម្ម៉ង់ដើម្បីផ្ញើទៅផ្ទះបាយ។',
  'Start Preparing': 'ចាប់ផ្តើមរៀបចំ',
  'Mark Ready': 'សម្គាល់ថារួចរាល់',
  'Preparing in kitchen': 'កំពុងចម្អិនក្នុងផ្ទះបាយ',
  'Confirm Served': 'បញ្ជាក់បានបម្រើ',
  'Mark Served': 'បញ្ជាក់បានបម្រើ',
  'Ready Pass': 'រួចរាល់នៅបញ្ជរ',
  'Delivered': 'បានបម្រើរួច',
  'Completed': 'បានបញ្ចប់',
  'Paid & Completed': 'បានទូទាត់ និងបញ្ចប់',
  'Fired': 'បានបញ្ជូន',

  // Enhanced Kitchen KDS
  'All Stations': 'គ្រប់ស្ថានីយ',
  'Active': 'កំពុងដំណើរការ',
  'History': 'ប្រវត្តិ',
  'All-Day Summary': 'សរុបមុខម្ហូបរង់ចាំចម្អិន',
  'Rush': 'បន្ទាន់',
  'RUSH': 'បន្ទាន់',
  'Normal': 'ធម្មតា',
  'Unrush': 'ដកបន្ទាន់',
  'Recall': 'ហៅត្រឡប់',
  'Bump / Ready': 'បញ្ជូន / រួចរាល់',
  'Allergy': 'ប្រតិកម្មអាហារ',
  'ORDER MODIFIED': 'ការកុម្ម៉ង់ត្រូវបានកែប្រែ',
  'LATE': 'យឺត',
  'CRITICAL': 'យឺតខ្លាំង',
  'Cooking': 'កំពុងចម្អិន',
  'Wastage': 'ខូចខាត',
  'Reusable': 'អាចប្រើឡើងវិញ',
  'Prepared Item Cancelled': 'មុខម្ហូបបានចម្អិនត្រូវលុបចោល',
  'Recorded: {outcome}': 'បានកត់ត្រា៖ {outcome}',
  'Sound On': 'បើកសំឡេង',
  'Sound Muted': 'បិទសំឡេង',
  '86 Menu Stock': 'ស្តុកមុខម្ហូប (86)',
  'Mark Sold Out (86)': 'ដាក់អស់ស្តុក (86)',
  'Mark Available': 'ដាក់មានស្តុកវិញ',
  'Sold out': 'អស់ស្តុក',
  'Out of ingredient': 'អស់គ្រឿងផ្សំ',
  'Prep finished': 'បញ្ឈប់ការរៀបចំ',
  'Equipment issue': 'បញ្ហាឧបករណ៍',
  'Reason (e.g. Out of ingredient)...': 'មូលហេតុ (ឧ. អស់គ្រឿងផ្សំ)...',
  'Confirm Sold Out': 'បញ្ជាក់អស់ស្តុក',
  'Cancel': 'បោះបង់',
  'Search dish or code...': 'ស្វែងរកមុខម្ហូប ឬកូដ...',
  'No bumped tickets yet today.': 'មិនទាន់មានប័ណ្ណចម្អិនរួចក្នុងថ្ងៃនេះទេ។',
  'Prep {time}': 'រយៈពេលចម្អិន {time}',
  'Cook': 'ចុងភៅ',
  'Chef or Cook': 'ចុងភៅ',
  'Kitchen Manager': 'អ្នកគ្រប់គ្រងផ្ទះបាយ',
  'Barista / Bartender': 'អ្នកឆុងភេសជ្ជៈ',

  // Cashier, Billing & Role Gates
  'Take Payment': 'ទទួលការទូទាត់',
  'Pay': 'ទូទាត់',
  'Cashier Session': 'វេនអ្នកគិតលុយ',
  'Session Open': 'បើកវេនរួច',
  'No Open Session': 'មិនទាន់បើកវេន',
  'Open Cashier Session': 'បើកវេនអ្នកគិតលុយ',
  'Close Session (Blind Count)': 'បិទវេន (រាប់ប្រាក់)',
  'Opening Float USD': 'ប្រាក់បើកវេន USD',
  'Opening Float KHR': 'ប្រាក់បើកវេន KHR',
  'Counted Cash USD': 'ប្រាក់រាប់បាន USD',
  'Counted Cash KHR': 'ប្រាក់រាប់បាន KHR',
  'Open Session': 'បើកវេន',
  'Close Session': 'បិទវេន',
  'Single Bill': 'វិក្កយបត្រតែមួយ',
  'Split 2': 'បំបែក ២',
  'Split 3': 'បំបែក ៣',
  'Split by Seats': 'បំបែកតាមកៅអី',
  'Generate Bill': 'បង្កើតវិក្កយបត្រ',
  'Balance Due': 'ទឹកប្រាក់ត្រូវបង់',
  'Paid': 'បានទូទាត់',
  'Unpaid': 'មិនទាន់ទូទាត់',
  'Payment Method': 'វិធីទូទាត់',
  'Amount Tendered': 'ទឹកប្រាក់ទទួល',
  'Change Currency': 'រូបិយប័ណ្ណប្រាក់អាប់',
  'Reference': 'លេខយោង',
  "Cash USD": 'សាច់ប្រាក់ USD',
  "Cash KHR": 'សាច់ប្រាក់ KHR',
  "Card": 'កាត',
  "Bank Transfer": 'ផ្ទេរតាមធនាគារ',
  "Opening Float": 'ប្រាក់បើកវេន',
  "Expected": 'ប្រាក់រំពឹងទុក',
  "Counted": 'ប្រាក់រាប់បាន',
  "Variance": 'លម្អៀង',
  "Split Bill": 'បំបែកវិក្កយបត្រ',
  "Bill {n}": 'វិក្កយបត្រ {n}',
  "Exact": 'គត់',
  "Still to Pay": 'នៅខ្វះ',
  "The KHQR image could not be loaded. Check KHQR_IMAGE_PATH in the .env file.": 'មិនអាចបង្ហាញរូប KHQR បានទេ។ សូមពិនិត្យ KHQR_IMAGE_PATH ក្នុងឯកសារ .env។',
  "KHQR code for the customer to scan": 'កូដ KHQR សម្រាប់អតិថិជនស្កេន',
  "Ask the customer to scan and pay {amount}": 'សូមឱ្យអតិថិជនស្កេន ហើយបង់ {amount}',
  "Transaction Reference": 'លេខយោងប្រតិបត្តិការ',
  "Enter the number shown on the customer's bank app after they pay.": 'បញ្ចូលលេខដែលបង្ហាញក្នុងកម្មវិធីធនាគាររបស់អតិថិជន ក្រោយពេលគាត់បង់ប្រាក់។',
  "Open a cashier session before taking cash.": 'សូមបើកវេនអ្នកគិតលុយ មុនពេលទទួលសាច់ប្រាក់។',
  "No riel exchange rate is set. Ask a manager to enter today's rate.": 'មិនទាន់មានអត្រាប្តូរប្រាក់រៀលទេ។ សូមឱ្យអ្នកគ្រប់គ្រងបញ្ចូលអត្រាថ្ងៃនេះ។',
  "Done": 'រួចរាល់',
  'Confirm Payment': 'បញ្ជាក់ការទូទាត់',
  'Processing...': 'កំពុងដំណើរការ...',
  'Starting...': 'កំពុងចាប់ផ្តើម...',
  'Marking ready...': 'កំពុងដាក់ជារួចរាល់...',
  'Saving...': 'កំពុងរក្សាទុក...',
  'Payment Confirmed': 'ការទូទាត់ជោគជ័យ',
  'Print Bill': 'បោះពុម្ពវិក្កយបត្រ',
  'Print Receipt': 'បោះពុម្ពបង្កាន់ដៃ',
  'Reprint Receipt': 'បោះពុម្ពបង្កាន់ដៃឡើងវិញ',
  'Reprint Receipt (COPY)': 'បោះពុម្ពឡើងវិញ (COPY)',
  'Print Now': 'បោះពុម្ពឥឡូវ',
  'Hide': 'លាក់',
  'Bill Preview': 'មើលវិក្កយបត្រមុនបោះពុម្ព',
  'Receipt Preview': 'មើលបង្កាន់ដៃមុនបោះពុម្ព',
  'Customer Bill': 'វិក្កយបត្រអតិថិជន',
  'Official Receipt': 'បង្កាន់ដៃទូទាត់ប្រាក់',
  'Printed {count}x': 'បានបោះពុម្ព {count} ដង',
  'Order No': 'លេខកុម្ម៉ង់',
  'Bill No': 'លេខវិក្កយបត្រ',
  'Server': 'អ្នកបម្រើ',
  'Time': 'ម៉ោង',
  'Subtotal': 'សរុបរង',
  'Discount': 'បញ្ចុះតម្លៃ',
  'Service Charge': 'ថ្លៃសេវា',
  'Tax': 'ពន្ធ',
  'Total': 'សរុប',
  'Receipt No': 'លេខបង្កាន់ដៃ',
  'Change': 'ប្រាក់អាប់',
  'Bar Counter': 'បញ្ជរបារ',
  'Counter Takeaway': 'កុម្ម៉ង់យកតាមខ្លួន',
  'Takeaway': 'កុម្ម៉ង់ខ្ចប់ (Takeaway)',
  'Dine-In': 'ញ៉ាំក្នុងហាង',
  'New Takeaway': 'កុម្ម៉ង់ខ្ចប់ថ្មី',
  'Pickup Name': 'ឈ្មោះអ្នកមកយក',
  'Pickup name and phone number': 'ឈ្មោះអ្នកមកយក និងលេខទូរស័ព្ទ',
  'Walk-in': 'ភ្ញៀវដើរចូល',
  'Add': 'បន្ថែម',
  'Active Takeaway Orders': 'ការកុម្ម៉ង់ខ្ចប់កំពុងដំណើរការ',
  'Pay & Send to Kitchen': 'ទូទាត់ និងបញ្ជូនទៅផ្ទះបាយ',
  'Send to Kitchen (Pay Later)': 'បញ្ជូនទៅផ្ទះបាយ (បង់ពេលក្រោយ)',
  'Send Takeaway to Kitchen': 'បញ្ជូនការកុម្ម៉ង់ខ្ចប់ទៅផ្ទះបាយ',
  'Add Items': 'បន្ថែមមុខម្ហូប',
  'Payment already started on this order.': 'ការទូទាត់បានចាប់ផ្តើមរួចហើយសម្រាប់ការកុម្ម៉ង់នេះ។',
  'Read-only view for your role.': 'មើលបានតែប៉ុណ្ណោះសម្រាប់តួនាទីរបស់អ្នក។',
  'No Tablet Workspace for This Role': 'មិនមានទំព័រឧបករណ៍សម្រាប់តួនាទីនេះទេ',
  'Your role ({role}) operates in the Back Office web portal.':
    'តួនាទីរបស់អ្នក ({role}) ប្រើប្រាស់នៅគេហទំព័រការិយាល័យ។',
  'Open Back Office': 'បើកការិយាល័យ',
  'Close': 'បិទ',
  "Another staff member opened this table's order. Ask them, a cashier or a supervisor to add items.":
    'បុគ្គលិកផ្សេងបានបើកការកុម្ម៉ង់នៃតុនេះ។ សូមឱ្យគាត់ អ្នកគិតលុយ ឬអ្នកគ្រប់គ្រងវេន បន្ថែមមុខម្ហូប។',
  'Take payment before closing table': 'សូមទូទាត់ប្រាក់ជាមុនសិនមុននឹងបិទតុ',
  'Payment required before closing table.': 'ត្រូវទូទាត់ប្រាក់ជាមុនសិនមុននឹងបិទតុ។',
  'Table is being cleaned. Mark cleaning done once ready for new guests.':
    'តុកំពុងសម្អាត។ សូមចុចរួចរាល់នៅពេលអាចទទួលភ្ញៀវថ្មីបាន។',
  'Cleaning Done': 'សម្អាតរួចរាល់',
  'Unpaid Check': 'មិនទាន់ទូទាត់',
  'Paid · Cleaning': 'ទូទាត់រួច · សម្អាត',
  'Direct / No Kitchen': 'ផ្ទាល់ / មិនឆ្លងកាត់ផ្ទះបាយ',

  // Common statuses from API
  'NotSent': 'មិនទាន់បញ្ជូន',
  'InProgress': 'កំពុងរៀបចំ',
  'InPreparation': 'កំពុងរៀបចំ',
  'Pending': 'រង់ចាំ',
  'Sent': 'បានបញ្ជូន',
  'Cancelled': 'បានលុបចោល',
  'Collected': 'បានយក',
  'Waiter': 'អ្នកបម្រើ',
  'Cashier': 'អ្នកគិតលុយ',
  'Restaurant Supervisor': 'អ្នកគ្រប់គ្រងភោជនីយដ្ឋាន',
  'Branch Manager': 'អ្នកគ្រប់គ្រងសាខា',
  'Restaurant Owner': 'ម្ចាស់ភោជនីយដ្ឋាន',
  'System Administrator': 'អ្នកគ្រប់គ្រងប្រព័ន្ធ',

  // Display preferences (Theme & Font size)
  'Theme Color': 'ពណ៌ផ្ទៃ',
  'Font Size': 'ទំហំអក្សរ',
  'Decrease font size': 'បង្រួមទំហំអក្សរ',
  'Increase font size': 'ពង្រីកទំហំអក្សរ',
  'Reset font size': 'កំណត់ទំហំអក្សរដើម',
  Emerald: 'បៃតងត្បូង',
  Ocean: 'ខៀវសមុទ្រ',
  Amber: 'លឿងទុំ',
  Rose: 'ផ្កាកុលាប',
  Indigo: 'ស្វាយខៀវ',
};

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    vars[key] === undefined || vars[key] === null ? match : String(vars[key]),
  );
}

interface I18nContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  t: (en: string, vars?: Vars) => string;
  tv: (value: string | null | undefined) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (en, vars) => fill(en, vars),
  tv: (v) => v ?? '',
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'km' || saved === 'en') {
        activeLangMemory = saved;
        setLangState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setLang = useCallback((next: Lang) => {
    activeLangMemory = next;
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  }, []);

  const t = useCallback(
    (en: string, vars?: Vars) => {
      if (lang !== 'km') return fill(en, vars);
      return fill(KM[en] ?? en, vars);
    },
    [lang],
  );

  const tv = useCallback(
    (value: string | null | undefined) => {
      if (!value) return '';
      if (lang !== 'km') return value;
      return KM[value] ?? value;
    },
    [lang],
  );

  return (
    <I18nContext.Provider value={{ lang, setLang, t, tv }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
