# Workflow: make the videos for one topic

**Goal:** turn one approved topic into finished, subtitled videos in English and Spanish, ready for the team to review.

**Why this order:** the cheap steps (writing) come first, so a bad idea costs pennies. The money is spent on video clips, so every paid step is checked against a spending cap first, and all clip prices are added up before any clip is started.

## Inputs
- The topic: title, angle (the point of view), why it matters now.
- The campaign: type, countries, goal, audience, languages (`en`, `es`), brand guide.
- Optional: the approved **avatar image**. With it, the same presenter appears in every scene. Without it, the scenes show different people (seen in the first real test on 2026-12-16).
- A spending cap in US dollars for this topic (default 6).

## Steps
1. **Write the scripts.** Claude writes one script per language: a hook, exactly 3 scenes of about 5 seconds (what is said, what is seen), a caption and hashtags. Rules in the prompt: no promises about results, no legal advice.
2. **Make 3 pictures**, one per scene, with Nano Banana 3. With an avatar, each picture uses it as the reference. Without one, picture 1 sets the look and pictures 2 and 3 copy it.
3. **Give each picture a link** Higgsfield can open (a private storage link that expires in 1 hour).
4. **Price the clips.** Ask Higgsfield for the price of each 5-second clip. If prices plus what is already spent pass the cap, stop here. Nothing has been paid for clips yet.
5. **Start the 3 clips together** (silent, 720p) and wait. Each takes about 3 minutes. A clip that fails or is rejected by moderation is not charged.
6. **Download each finished clip.** Higgsfield deletes its files after 7 days, so copy them straight away.
7. **Build one video per language:** join the 3 clips, burn in the subtitles from that language's script (30 characters per line, bottom of the screen above TikTok's buttons). If the subtitle step fails, the video is still made and the `.srt` is offered as a separate file.
8. **Write the cost file** (`cost.json`), even if something failed.

The pictures and clips are made once and shared by both languages. Only the script, subtitles and final file differ.

## Tools used
- `tools/make-video.mts`: runs all of the above from the command line (`--dry` makes everything with fake providers and spends nothing).
- Code behind it: `dashboard/src/lib/pipeline/makeVideo.ts`, `dashboard/src/lib/ai/` (Claude, Nano Banana, Higgsfield), `dashboard/src/lib/media/` (subtitles, joining).

## Done looks like
In `temp/outputs/<topic>/`: `picture-1..3`, `clip-1..3.mp4`, `video-en.mp4`, `video-es.mp4`, `video-en.srt`, `video-es.srt`, `scripts.json`, `cost.json`. Videos are 15 seconds, 720 by 1280. A person has watched them: the picture matches the script, the subtitles are readable, Spanish accents are right.

## Real numbers (first live run, 2026-12-16)
- Time: about 4 minutes 15 seconds. Cost: USD 4.31 (3 pictures at the maximum 0.113, 3 clips at 1.32).
- A 5-second 720p clip costs 1.32 (rate 0.2647 per second). 480p is 0.1177 per second, 1080p is 0.6518.

## If something fails
- **Spending cap reached:** nothing more is bought. Raise the cap on purpose, or use fewer clips.
- **A clip fails or is moderated:** no charge. Try again with a different picture or prompt.
- **Higgsfield says insufficient balance (403):** add funds in the Higgsfield console, then run again.
- **Subtitles missing in the video:** use the `.srt` file; the video was still joined.
- **Never** print or paste a key. If a message seems to contain one, stop and tell the user.
