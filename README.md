# BrandScout AI

An AI research agent that finds growing brands worldwide that could be interested in concert marketing and sponsorship partnerships.

## What it does

* Searches by region (North America, Europe, Asia, Middle East, Australia and New Zealand, Africa, South America, Global), optional countries, and ten industries.
* Looks for recent growth, expansion, product launches, rising marketing, a Gen Z and millennial audience, and sponsorship or influencer activity.
* For each brand: name, country, industry, website, employees, CEO, founders, marketing head, LinkedIn links and recent growth activities.
* Gives a partnership suitability score out of 10 and shows exactly how every point was earned.
* Dashboard with filters (region, country, industry, size, score), saved brands and Excel export (a Brands sheet and a Sources sheet).
* Installs as an app on phone or computer.

## Research rules

* Live research uses Google Gemini with Google Search. Every fact carries its source link and date.
* A fact is marked "Verified in search" when its website appeared in Google's own results, and "Check this link" when it did not.
* Missing facts say "Not found in sources" with a LinkedIn search link. Names are never guessed.
* Company size, CEO, founders and LinkedIn pages are cross checked with Wikidata.

## Setup

1. Get a free Gemini API key at https://aistudio.google.com/apikey
2. Open the app, click AI settings, paste the key and click Save.

The key and saved brands stay in the user's own browser. The app has no server and no database.
