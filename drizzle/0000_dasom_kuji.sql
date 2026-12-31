CREATE TABLE `draws` (
  `request_id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `name_key` text NOT NULL UNIQUE,
  `envelope` integer NOT NULL UNIQUE CHECK (`envelope` BETWEEN 1 AND 20),
  `reward_slot` integer NOT NULL UNIQUE CHECK (`reward_slot` BETWEEN 1 AND 20),
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
