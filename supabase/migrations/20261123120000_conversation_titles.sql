-- A title for each conversation of the web chat, shown in the list of conversations.
--
-- Written by the model in the first answer that has something to name (in the interface language), or
-- by the user with Rename. Null until then; the web app shows the date instead. The service writes the
-- model's title only while it is still null, in the same statement, so a rename always wins.
-- The list itself reads (owner, updated_at desc), which the index conversations_owner_idx already serves.

alter table chat.conversations
  add column title text check (title is null or char_length(title) between 1 and 80);
