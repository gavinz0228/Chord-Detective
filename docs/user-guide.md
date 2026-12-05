# User guide

[Documentation index](../README.md#documentation)

The language menu supports English, simplified Chinese and traditional Chinese. The initial language follows browser preferences unless a saved choice exists.

## Find chords in a song

1. Open **Song chords** (`index.html?mode=file`).
2. Select or drop an audio file. The limit is 64 MiB and 15 minutes.
3. Allow the initial model preparation to finish. File recognition starts automatically when the model and recording are ready.
4. Listen while following the waveform and highlighted chord rows. Click the waveform or a result row to play from that point.
5. Compare the detected chords with the recording. Use a segment's **Edit** button to correct its chord or timing.
6. Export JSON, CSV or TXT to keep a copy of the results.

Recognition may produce gaps or incorrect chords, especially with dense arrangements, percussion, distorted instruments or strong vocals. The minimum match-score control filters the displayed rows; it does not delete segments or exclude them from export/playback.

**Quick vocal reduction** is available for stereo files. It is a stereo-processing shortcut, not the same operation as neural stem separation. It can remove useful instrument content as well as vocals.

## Listen to the detected chords

When results are available, the normal playback button plays the recording and synthesized chords together. **Play chords along / 同步播放和弦** starts checked.

- Adjust **Audio volume** and **Chord volume** separately.
- Turn synchronized chords off to compare against the recording alone.
- Turn the recording volume down to focus on the chord interpretation.
- Pause or jump to another segment; the chord track follows the same playback position.
- Editing a segment pauses playback. Resume to hear the revised result.

The recognition-page transpose buttons change the displayed and synthesized chords. **They do not pitch-shift the source recording.** Return to zero for an original-key comparison, or use the audio transposer for a pitch-shifted recording. Chord synthesis is a listening aid, not a reproduction of the original instrument, rhythm, strumming or inversion choices beyond the specified slash bass.

## Edit and export chord segments

Edit chords in the original key, for example `C`, `Am7` or `D/F#`. Segment times are seconds within the recording and cannot overlap adjacent segments.

The editor supports applying a correction, deleting a segment, merging the following segment into the selected one while keeping the selected chord, and undoing recent edits. To correct a repeated chord, enter its replacement and choose **Replace all** in the edit dialog. The button shows the number of matching chords across the full result set, including hidden rows. Every segment keeps its original timing; time-field changes apply only through the single-segment Apply button. A bulk replacement is one undo step. Matching includes enharmonic root and bass spellings but keeps chord qualities and slash basses distinct.

Undo is limited to the latest 20 committed edits and is reset when another result set is loaded. Match scores remain the original algorithm scores after editing.

Exports contain all segments, including rows hidden by the match-score filter. Chord exports use the original key, not the temporary listening/display transposition. The [architecture guide](architecture.md#export-contract) describes the fields.

## Recognize a live instrument

Open **Live instrument**, grant microphone access and start listening. Play a clear chord and give it time to stabilize before changing chords. Stop listening when finished. Headphones help avoid the microphone capturing speaker playback.

This tool identifies harmonies; it is different from **Hum to melody**, which tracks a single sung note at a time.

## Separate vocals and accompaniment

1. Open `index_demucs.html` and load a file no longer than five minutes.
2. Select **Start separation**. First use requests confirmation before downloading the large model.
3. Keep the page open while processing. Duration and memory use depend on the device.
4. The app analyzes accompaniment by default. Selecting another stem changes the analyzed audio and starts recognition again.
5. Play and inspect the result, then export it.

Repeating separation starts from the original recording. Stem results are not automatically saved to local song history. A low-memory phone may be unable to process a file that is within the nominal size/duration limits.

## Transpose the audio itself

Open `transpose.html`, choose a recording and set the semitone shift from −12 to +12. Compare original and shifted playback, then download the rendered WAV. Changing the shift invalidates the previously rendered version. Longer recordings can take time and substantial memory to render.

## Turn humming into notes

Open `melody.html`, start recording and hum or sing one note at a time in a quiet room. Recording stops at 60 seconds. Review the resulting notes, edit them, listen back and export MIDI. Optional sixteenth-note quantization uses the selected BPM; leave it off to retain the detected timing more directly.

This is monophonic melody transcription, not song identification or full-arrangement transcription. MIDI contains note events rather than the original vocal recording.

## Keep or remove local data

The song-history menu restores recordings and chord results previously saved in this browser. Removing one history item or clearing history deletes its local saved data; the currently open audio can remain on screen. Export first if you need to keep the result. Storage is separate across browsers, private sessions, devices and domains, including different localhost ports.
