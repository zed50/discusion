-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Nov 10, 2026 at 06:30 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.0.30

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

CREATE TABLE `groups` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(32) NOT NULL,
  `is_available` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_groups_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE `activity_logs` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `target_user_id` int(11) DEFAULT NULL,
  `group_id` int(11) DEFAULT NULL,
  `actor_role` varchar(20) DEFAULT NULL,
  `target_resource_type` varchar(32) DEFAULT NULL,
  `target_resource_id` bigint(20) DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `description` varchar(500) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_activity_created_at` (`created_at`),
  KEY `idx_activity_user_id` (`user_id`),
  KEY `idx_activity_group_created` (`group_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE `permanent_user_blocks` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `blocked_user_id` int(11) NOT NULL,
  `identity_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `blocked_by` int(11) NOT NULL,
  `blocked_by_role` varchar(20) NOT NULL,
  `group_id` int(11) DEFAULT NULL,
  `status` varchar(32) NOT NULL DEFAULT 'PERMANENTLY_BLOCKED',
  `blocked_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_permanent_user_block_identity_hash` (`identity_hash`),
  KEY `idx_permanent_user_blocked_user_id` (`blocked_user_id`),
  KEY `idx_permanent_user_blocked_by` (`blocked_by`),
  KEY `idx_permanent_user_blocks_group` (`group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO `groups` (`name`) VALUES
('Group 1'), ('Group 2'), ('Group 3'), ('Group 4'), ('Group 5'),
('Group 6'), ('Group 7'), ('Group 8'), ('Group 9'), ('Group 10'),
('Group 11'), ('Group 12'), ('Group 13'), ('Group 14'), ('Group 15'),
('Group 16'), ('Group 17'), ('Group 18'), ('Group 19'), ('Group 20');

--
-- Database: `discussion_platform`
--

-- --------------------------------------------------------

--
-- Table structure for table `answer`
--

CREATE TABLE `answer` (
  `id` int(11) NOT NULL,
  `content` text NOT NULL,
  `question_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `image_path` varchar(255) DEFAULT NULL,
  `video_path` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `answer`
--

INSERT INTO `answer` (`id`, `content`, `question_id`, `user_id`, `image_path`, `video_path`, `created_at`) VALUES
(1, 'A USB flash drive: At least 4GB or 8GB of storage (note: this will be completely erased).   The Ubuntu ISO image: Download the latest LTS (Long Term Support) version from the official Ubuntu Desktop download page.   Bootable USB creation software: Such as Rufus (for Windows) or BalenaEtcher (for macOS, Linux, or Windows)\n', 1, 2, NULL, NULL, '2026-10-18 18:50:12'),
(2, 'He gave away a fortune: Early on, when his friend and investor George Westinghouse was struggling financially, Tesla literally tore up his royalty contract to save the company. That single contract would\'ve made him one of the richest people on Earth from his AC power patents\n', 2, 2, NULL, NULL, '2026-10-18 18:59:22'),
(3, 'The Wardenclyffe project failed: He poured almost every penny he had left into building this huge wireless power tower on Long Island. But then J.P. Morgan pulled his funding, the project collapsed, and Tesla went bankrupt.\n', 2, 2, NULL, NULL, '2026-10-18 18:59:45'),
(4, 'He just wasn\'t a businessman: Tesla cared way more about inventing and science than managing money or filing patents properly.', 2, 2, NULL, NULL, '2026-10-18 19:00:06'),
(5, 'qwertyuisdfghj', 7, 1, NULL, NULL, '2026-10-28 11:11:13'),
(6, 'jhgxcbnm,.mnb', 8, 8, NULL, NULL, '2026-11-06 11:24:41'),
(7, 'wertyuisdfgj', 9, 8, '1793986255201-216003620-15eed7db-434b-47ab-a1c2-468b538c662e.png', NULL, '2026-11-06 17:30:55'),
(8, 'wertyuiof', 10, 26, NULL, NULL, '2026-11-06 17:41:21');

-- --------------------------------------------------------

--
-- Table structure for table `chat_messages`
--

CREATE TABLE `chat_messages` (
  `id` bigint(20) NOT NULL,
  `sender_id` int(11) NOT NULL,
  `recipient_id` int(11) NOT NULL,
  `content` varchar(4000) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `read_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `chat_messages`
--

INSERT INTO `chat_messages` (`id`, `sender_id`, `recipient_id`, `content`, `created_at`, `is_read`, `read_at`) VALUES
(1, 3, 1, 'hi', '2026-10-30 12:40:05', 0, NULL),
(2, 3, 1, 'hi bro how are you', '2026-10-30 13:02:02', 0, NULL),
(3, 8, 3, 'hi jerm', '2026-10-30 13:06:10', 1, '2026-10-30 13:11:22'),
(4, 3, 8, 'hi jokk can you ask me a question please?', '2026-10-30 13:11:47', 1, '2026-10-30 13:12:35'),
(5, 3, 1, 'bro am soory i lat', '2026-10-30 13:12:12', 0, NULL);

-- --------------------------------------------------------

--
-- Table structure for table `question`
--

CREATE TABLE `question` (
  `id` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` text NOT NULL,
  `user_id` int(11) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `topic_id` int(11) DEFAULT NULL,
  `custom_topic` varchar(60) DEFAULT NULL,
  `group_id` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `question`
--

INSERT INTO `question` (`id`, `title`, `description`, `user_id`, `created_at`, `topic_id`, `custom_topic`) VALUES
(1, 'how to install ubuntu', 'qwt', 1, '2026-10-18 12:56:54', 15, NULL),
(2, 'Despite pioneering revolutionary inventions like alternating current (AC) electricity and wireless energy transmission, Nikola Tesla spent his final years living in poverty and relative isolation. When and where did he die, what was the official caus', 'qwert', 2, '2026-10-18 18:54:58', 41, NULL),
(3, 'why python is more useful the java script  to build data seted', 'why python is more useful the java script  to build data seted', 2, '2026-10-18 19:12:42', 2, NULL),
(4, 'i want clear explenetion about space inovation', 'i want clear explenetion about space inovation', 2, '2026-10-18 19:19:24', 20, NULL),
(5, 'why python is more useful the java script  to build data seted', 'why python is more useful the java script  to build data seted', 1, '2026-10-20 17:09:23', 10, NULL),
(6, 'why python is more useful the java script  to build data seted', 'why python is more useful the java script  to build data seted', 1, '2026-10-20 17:11:36', 19, NULL),
(7, 'i want clear explenetion about space inovation', 'qwertysdfghj', 1, '2026-10-28 11:10:44', 1, NULL),
(8, 'why ethiopian ethioction policy is not', 'qwertyuiodfghjkl', 8, '2026-11-06 11:24:02', 6, NULL),
(9, 'what is the impact ai for the feauter', 'qwertiopdfgjkl;v', 8, '2026-11-06 17:29:08', 3, NULL),
(10, 'qwerp[sdfhj;', 'etyuiosdfghjkl', 26, '2026-11-06 17:41:01', 12, NULL);

-- --------------------------------------------------------

--
-- Table structure for table `topic`
--

CREATE TABLE `topic` (
  `id` int(11) NOT NULL,
  `name` varchar(60) NOT NULL,
  `slug` varchar(60) NOT NULL,
  `category` varchar(60) NOT NULL DEFAULT 'Other',
  `category_slug` varchar(60) NOT NULL DEFAULT 'other',
  `subgroup` varchar(60) DEFAULT NULL,
  `description` varchar(255) DEFAULT NULL,
  `sort_order` int(11) NOT NULL DEFAULT 100
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `topic`
--

INSERT INTO `topic` (`id`, `name`, `slug`, `category`, `category_slug`, `subgroup`, `description`, `sort_order`) VALUES
(1, 'Climate Change', 'climate-change', 'Climate & Environment', 'climate-environment', NULL, NULL, 10),
(2, 'Technology', 'technology', 'Technology & AI', 'technology-ai', NULL, NULL, 20),
(3, 'AI', 'ai', 'Technology & AI', 'technology-ai', NULL, NULL, 20),
(4, 'War & Peace', 'war-and-peace', 'War & Peace', 'war-peace', NULL, NULL, 40),
(5, 'Sports', 'sports', 'Society & Life', 'society-life', NULL, NULL, 90),
(6, 'Education', 'education', 'Society & Life', 'society-life', NULL, NULL, 90),
(7, 'Agriculture', 'agriculture', 'Agriculture & Food', 'agriculture-food', NULL, NULL, 60),
(8, 'Health', 'health', 'Society & Life', 'society-life', NULL, NULL, 90),
(9, 'Economy & Jobs', 'economy-and-jobs', 'Economy & Growth', 'economy-growth', NULL, NULL, 30),
(10, 'Clean Energy', 'clean-energy', 'Climate & Environment', 'climate-environment', NULL, NULL, 10),
(11, 'Poverty', 'poverty', 'Economy & Growth', 'economy-growth', NULL, NULL, 30),
(12, 'Human Rights', 'human-rights', 'Society & Life', 'society-life', NULL, NULL, 90),
(13, 'Science', 'science', 'Technology & AI', 'technology-ai', NULL, NULL, 20),
(14, 'Food & Water', 'food-and-water', 'Agriculture & Food', 'agriculture-food', NULL, NULL, 60),
(15, 'General', 'general', 'Other', 'other', NULL, NULL, 100),
(16, 'Pollution & Waste', 'pollution-and-waste', 'Climate & Environment', 'climate-environment', NULL, 'Air, water and plastic pollution and how to reduce waste', 10),
(17, 'Forests & Biodiversity', 'forests-and-biodiversity', 'Climate & Environment', 'climate-environment', NULL, 'Protecting forests, wildlife and ecosystems', 10),
(18, 'Disasters & Resilience', 'disasters-and-resilience', 'Climate & Environment', 'climate-environment', NULL, 'Floods, droughts and how communities prepare and recover', 10),
(19, 'Cybersecurity & Privacy', 'cybersecurity-and-privacy', 'Technology & AI', 'technology-ai', NULL, 'Staying safe online and protecting personal data', 20),
(20, 'Space & Innovation', 'space-and-innovation', 'Technology & AI', 'technology-ai', NULL, 'Space exploration and new inventions', 20),
(21, 'Robotics & Automation', 'robotics-and-automation', 'Technology & AI', 'technology-ai', NULL, 'Robots, automation and the future of work', 20),
(22, 'Entrepreneurship & Business', 'entrepreneurship-and-business', 'Economy & Growth', 'economy-growth', NULL, 'Starting and growing businesses that create jobs', 30),
(23, 'Trade & Finance', 'trade-and-finance', 'Economy & Growth', 'economy-growth', NULL, 'Trade, banking, money and investment', 30),
(24, 'Diplomacy & Conflict Resolution', 'diplomacy-and-conflict-resolution', 'War & Peace', 'war-peace', NULL, 'How conflicts end and how peace is built', 40),
(25, 'Refugees & Humanitarian Aid', 'refugees-and-humanitarian-aid', 'War & Peace', 'war-peace', NULL, 'Helping people displaced by war and disaster', 40),
(26, 'Nuclear Weapons & Security', 'nuclear-weapons-and-security', 'War & Peace', 'war-peace', NULL, 'Arms control, nuclear risks and global security', 40),
(27, 'Natural Resources (General)', 'natural-resources-general', 'Natural Resources', 'natural-resources', NULL, 'Renewable and non-renewable resources and how to use them wisely', 50),
(28, 'Water & Oceans', 'water-and-oceans', 'Natural Resources', 'natural-resources', 'Renewable', 'Fresh water, rivers, seas and how to protect them', 50),
(29, 'Soil & Land', 'soil-and-land', 'Natural Resources', 'natural-resources', 'Renewable', 'Soil health, land use and erosion', 50),
(30, 'Oil & Petrol', 'oil-and-petrol', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Crude oil, petrol, diesel and fuel prices', 50),
(31, 'Natural Gas', 'natural-gas', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Gas production, use and its future', 50),
(32, 'Coal', 'coal', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Coal mining, power and the move away from it', 50),
(33, 'Gold', 'gold', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Gold mining, value and its role in economies', 50),
(34, 'Diamonds & Gemstones', 'diamonds-and-gemstones', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Diamond and gemstone mining, trade and ethics', 50),
(35, 'Minerals & Metals', 'minerals-and-metals', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Lithium, copper, iron and rare minerals', 50),
(36, 'Mining & Resource Rights', 'mining-and-resource-rights', 'Natural Resources', 'natural-resources', 'Non-renewable', 'Fair mining, ownership and sharing resource wealth', 50),
(37, 'Farming Technology', 'farming-technology', 'Agriculture & Food', 'agriculture-food', NULL, 'Modern tools, irrigation and smart farming', 60),
(38, 'Food Security & Hunger', 'food-security-and-hunger', 'Agriculture & Food', 'agriculture-food', NULL, 'Ending hunger and making food available to everyone', 60),
(39, 'Great Minds & Leaders (General)', 'great-minds-general', 'Great Minds & Leaders', 'great-minds', NULL, 'Any other person whose ideas helped solve real problems', 70),
(40, 'Elon Musk', 'elon-musk', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'Electric cars, space and technology ideas and their impact', 70),
(41, 'Nikola Tesla', 'nikola-tesla', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'Electricity, inventions and lessons from his life', 70),
(42, 'Jack Ma', 'jack-ma', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'Business, e-commerce and entrepreneurship', 70),
(43, 'Steve Jobs', 'steve-jobs', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'Design, products and leadership', 70),
(44, 'Alan Turing', 'alan-turing', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'Computing, code-breaking and the origins of AI', 70),
(45, 'Ada Lovelace', 'ada-lovelace', 'Great Minds & Leaders', 'great-minds', 'Technology & Economy', 'The first computer programmer and her ideas', 70),
(46, 'J. Robert Oppenheimer', 'j-robert-oppenheimer', 'Great Minds & Leaders', 'great-minds', 'Science & War', 'Nuclear science, the atomic bomb and responsibility', 70),
(47, 'Albert Einstein', 'albert-einstein', 'Great Minds & Leaders', 'great-minds', 'Science & War', 'Physics, ideas and views on peace', 70),
(48, 'Marie Curie', 'marie-curie', 'Great Minds & Leaders', 'great-minds', 'Science & War', 'Radioactivity, discoveries and science for health', 70),
(49, 'Nelson Mandela', 'nelson-mandela', 'Great Minds & Leaders', 'great-minds', 'Peace & Rights', 'Freedom, reconciliation and leadership', 70),
(50, 'Rosa Parks', 'rosa-parks', 'Great Minds & Leaders', 'great-minds', 'Peace & Rights', 'Civil rights and peaceful resistance', 70),
(51, 'Mahatma Gandhi', 'mahatma-gandhi', 'Great Minds & Leaders', 'great-minds', 'Peace & Rights', 'Nonviolence and the independence movement', 70),
(52, 'Martin Luther King Jr.', 'martin-luther-king-jr', 'Great Minds & Leaders', 'great-minds', 'Peace & Rights', 'Civil rights, justice and nonviolence', 70),
(53, 'Malala Yousafzai', 'malala-yousafzai', 'Great Minds & Leaders', 'great-minds', 'Peace & Rights', 'Education rights for girls', 70),
(54, 'Norman Borlaug', 'norman-borlaug', 'Great Minds & Leaders', 'great-minds', 'Agriculture & Environment', 'Crop science and the Green Revolution', 70),
(55, 'Wangari Maathai', 'wangari-maathai', 'Great Minds & Leaders', 'great-minds', 'Agriculture & Environment', 'Tree planting, environment and women leadership', 70),
(56, 'Future Opportunities', 'future-opportunities', 'Opportunities & Threats', 'opportunities-threats', NULL, 'Jobs, inventions and chances that can improve the world', 80),
(57, 'Future Risks & Threats', 'future-risks-and-threats', 'Opportunities & Threats', 'opportunities-threats', NULL, 'Dangers the world must prepare for, and how to reduce them', 80),
(58, 'Pandemics & Biosecurity', 'pandemics-and-biosecurity', 'Opportunities & Threats', 'opportunities-threats', NULL, 'Disease outbreaks and how to prevent them', 80),
(59, 'AI Risks & Ethics', 'ai-risks-and-ethics', 'Opportunities & Threats', 'opportunities-threats', NULL, 'Safe, fair and responsible use of AI', 80),
(60, 'Other', 'other', 'Other', 'other', NULL, 'Your topic is not listed? Choose this and write your own', 100);

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` int(11) NOT NULL,
  `username` varchar(50) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `full_name` varchar(100) DEFAULT NULL,
  `first_name` varchar(50) DEFAULT NULL,
  `last_name` varchar(50) DEFAULT NULL,
  `group_id` int(11) DEFAULT NULL,
  `bio` varchar(300) DEFAULT NULL,
  `avatar_url` varchar(255) DEFAULT NULL,
  `role` varchar(20) NOT NULL DEFAULT 'USER',
  `approval_status` varchar(20) NOT NULL DEFAULT 'APPROVED',
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `approved_by` int(11) DEFAULT NULL,
  `approved_at` timestamp NULL DEFAULT NULL,
  `token_version` int(11) NOT NULL DEFAULT 0,
  `preferred_language` varchar(2) NOT NULL DEFAULT 'en'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE `discussion_comments` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `question_id` int(11) NOT NULL,
  `answer_id` int(11) DEFAULT NULL,
  `user_id` int(11) DEFAULT NULL,
  `content` varchar(2000) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_discussion_comments_question` (`question_id`, `created_at`),
  KEY `idx_discussion_comments_answer` (`answer_id`, `created_at`),
  CONSTRAINT `fk_discussion_comments_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_discussion_comments_answer` FOREIGN KEY (`answer_id`) REFERENCES `answer` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_discussion_comments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE `notifications` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `recipient_id` int(11) NOT NULL,
  `group_id` int(11) NOT NULL,
  `type` varchar(40) NOT NULL,
  `message` varchar(500) NOT NULL,
  `question_id` int(11) DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_notifications_recipient_group` (`recipient_id`, `group_id`, `is_read`, `created_at`),
  CONSTRAINT `fk_notifications_recipient` FOREIGN KEY (`recipient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notifications_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notifications_question` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `username`, `email`, `password`, `created_at`, `full_name`, `bio`, `avatar_url`) VALUES
(1, 'jokmas', 'zelalemassefa726@gmail.com', '$2b$10$sRDg4zYmBDBD3II/szVSsO8/Kq4dJKpbn7APCy92m6ZYZqMS8B2Q6', '2026-10-18 12:56:04', NULL, NULL, NULL),
(2, 'jokmas', 'jok@gmail.com', '$2b$10$mMHiveDbjTtfMowCiU3X4OBr34XEM5hXh3IRqO4dT7dpv38JuLZsW', '2026-10-18 18:02:09', NULL, NULL, NULL),
(3, 'jerm', 'jerm@gmail.com', '$2b$10$6fdFeFY/lwybc.WKPsAQr.oRZWTymQeCDp.e/98zX1cL0bz3Fzhbi', '2026-10-30 12:39:26', NULL, NULL, NULL),
(8, 'jokkkk', 'jokk@gmail.com', '$2b$10$QftMRQsbCY4/FtMURb9X2.z8fEhzPQivtxE4jJPGOJTjT5LtuLnoa', '2026-10-30 13:05:36', NULL, NULL, NULL),
(26, 'zag', 'zag@gmail.com', '$2b$10$tNW5Riry2heBtxEcvwnolep2UcsU5s7/H2DCj1I12lnTsZSxK3ULG', '2026-11-06 17:39:29', NULL, NULL, NULL);

--
-- Indexes for dumped tables
--

--
-- Indexes for table `answer`
--
ALTER TABLE `answer`
  ADD PRIMARY KEY (`id`),
  ADD KEY `question_id` (`question_id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `chat_messages`
--
ALTER TABLE `chat_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_chat_sender_recipient_id` (`sender_id`,`recipient_id`,`id`),
  ADD KEY `idx_chat_recipient_sender_id` (`recipient_id`,`sender_id`,`id`),
  ADD KEY `idx_chat_unread` (`recipient_id`,`is_read`);

--
-- Indexes for table `question`
--
ALTER TABLE `question`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`),
  ADD KEY `fk_question_topic` (`topic_id`),
  ADD KEY `idx_question_group_created` (`group_id`,`created_at`);

--
-- Indexes for table `topic`
--
ALTER TABLE `topic`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `name` (`name`),
  ADD UNIQUE KEY `slug` (`slug`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`),
  ADD KEY `idx_users_group_status` (`group_id`,`role`,`approval_status`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `answer`
--
ALTER TABLE `answer`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT for table `chat_messages`
--
ALTER TABLE `chat_messages`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `question`
--
ALTER TABLE `question`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=11;

--
-- AUTO_INCREMENT for table `topic`
--
ALTER TABLE `topic`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=61;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=27;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `answer`
--
ALTER TABLE `answer`
  ADD CONSTRAINT `answer_ibfk_1` FOREIGN KEY (`question_id`) REFERENCES `question` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `answer_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `question`
--
ALTER TABLE `question`
  ADD CONSTRAINT `fk_question_topic` FOREIGN KEY (`topic_id`) REFERENCES `topic` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `question_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_question_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`) ON DELETE RESTRICT;

--
-- Constraints for group memberships
--
ALTER TABLE `users`
  ADD CONSTRAINT `fk_users_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`) ON DELETE RESTRICT;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
