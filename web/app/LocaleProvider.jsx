"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { readStorageSnapshot, subscribeToBrowserStorage } from "../game/hooks/browserStorage.mjs";

const translations = {
  "FARM VS MONSTERS · STUDIO": "فارم ضد الوحوش · الاستديو",
  "Main navigation": "التنقل الرئيسي",
  "Loading stage details…": "جارٍ تحميل تفاصيل المرحلة…",
  "Home": "الرئيسية",
  "Monsters": "الوحوش",
  "Plants": "النباتات",
  "Stages": "المراحل",
  "The Beginning": "بداية المغامرة",
  "The first steps of the farm adventure. New characters inherit this stage recipe when added.": "الخطوات الأولى في مغامرة المزرعة. ترث الشخصيات الجديدة وصفة هذه المرحلة عند إضافتها.",
  "Prototype recipe": "وصفة تجريبية",
  "Not published yet": "لم تُنشر بعد",
  "Stage battlefield": "ساحة المرحلة",
  "Empty preview · no characters": "معاينة فارغة · دون شخصيات",
  "Empty farm battlefield background without monsters, plant units, or farmers": "خلفية ساحة مزرعة فارغة دون وحوش أو وحدات نباتية أو مزارعين",
  "Farm battlefield": "ساحة المزرعة",
  "Stage recipe": "وصفة المرحلة",
  "Inherited defaults": "إعدادات افتراضية موروثة",
  "Target waves": "عدد الموجات المستهدف",
  "Default monsters per group": "العدد الافتراضي للوحوش في المجموعة",
  "Monster spawn interval": "الفاصل بين ظهور الوحوش",
  "First spawn delay": "تأخير الظهور الأول",
  "Default plants per entry": "العدد الافتراضي للنباتات عند الإضافة",
  "Default monster wave": "موجة الإضافة الافتراضية",
  "wave": "موجة",
  "New plant defaults": "إعدادات النباتات الجديدة",
  "Visible, unlocked, and enabled": "مرئية ومفتوحة ومفعّلة",
  "Custom plant settings": "إعدادات نباتات مخصصة",
  "Preview stage": "معاينة المرحلة",

  "waves": "موجات",
  "monsters": "وحوش",
  "seconds": "ثوانٍ",
  "plants": "نباتات",
  "Health": "الصحة",
  "Speed": "السرعة",
  "Damage": "الضرر",
  "Attack interval": "فاصل الهجوم",
  "Plant health": "صحة النباتات",
  "Plant damage": "ضرر النباتات",
  "Plant attack count": "عدد هجمات النباتات",
  "Stage composition and readiness": "تكوين المرحلة وجاهزيتها",
  "Stage overview": "نظرة عامة على المرحلة",
  "Manage the stage roster, inherited difficulty recipe, and release readiness.": "أدر تشكيل المرحلة ووصفة الصعوبة الموروثة وجاهزية النشر.",
  "Difficulty": "الصعوبة",
  "Monster groups": "مجموعات الوحوش",
  "Total monsters": "إجمالي الوحوش",
  "Monster variety": "تنوع الوحوش",
  "Configured waves": "الموجات المهيأة",
  "Plant types": "أنواع النباتات",
  "Plant placement limit": "الحد الأقصى لزراعة النباتات",
  "Projectile plants": "نباتات المقذوفات",
  "Defensive plants": "النباتات الدفاعية",
  "Energy producers": "منتجات الطاقة",
  "Farmer": "المزارع",
  "Readiness warnings": "تحذيرات الجاهزية",
  "Add at least one monster group.": "أضف مجموعة وحوش واحدة على الأقل.",
  "Add at least one plant type.": "أضف نوع نبات واحداً على الأقل.",
  "Assign a farmer to this stage.": "عيّن مزارعاً لهذه المرحلة.",
  "Choose this stage background in Battle HUD.": "اختر خلفية هذه المرحلة من محرر واجهة المعركة.",
  "Configured waves are below the recipe target.": "عدد الموجات المهيأة أقل من العدد المستهدف في الوصفة.",
  "No composition warnings detected. Release checks still verify publication status and asset readiness.": "لا توجد تحذيرات في التشكيلة. ستظل بوابة الإصدار تتحقق من حالة النشر وجاهزية الأصول.",
  "Pressure is summarized from configured monster groups and waves; defensive capacity is summarized from selected plant roles and placement limits. This is a roster analysis, not a simulated balance score.": "يُلخّص ضغط المواجهة من مجموعات الوحوش والموجات، وتُلخّص القدرة الدفاعية من أدوار النباتات وحدود زراعتها. هذا تحليل للتشكيلة وليس نتيجة محاكاة توازن.",
  "Plant attack interval": "فاصل هجوم النباتات",
  "Plant range bonus": "زيادة مدى النباتات",
  "cells": "خلايا",
  "Plant energy cost": "تكلفة طاقة النباتات",
  "Plant recharge": "إعادة شحن النباتات",
  "Plant range": "مدى النباتات",
  "Projectile speed": "سرعة المقذوف",
  "Energy output": "إنتاج الطاقة",
  "Stage defaults are inherited by new roster entries. Existing entries keep their saved overrides; the original library asset is never modified.": "ترث العناصر الجديدة وصفة المرحلة. تحتفظ العناصر ذات التعديلات الصريحة بقيمها، وتستخدم العناصر غير المعدلة قيم الوصفة، ولا يتغير أصل المكتبة أبداً.",
  "These defaults apply to newly added characters only. Existing stage entries and original library assets are not rewritten.": "تُطبّق هذه الإعدادات الافتراضية على الشخصيات الجديدة فقط، ولا تغيّر العناصر الموجودة في المرحلة أو أصول المكتبة الأصلية.",
  "saved groups": "مجموعات محفوظة",
  "Selection slot": "مساحة اختيار",
  "Open the library to choose plants": "افتح المكتبة لاختيار النباتات",
  "No character artwork in this preview": "لا تظهر صور الشخصيات في هذه المعاينة",
  "Plant groups are hidden": "مجموعات النباتات مخفية",
  "Plant artwork is hidden in this preview": "صور النباتات مخفية في هذه المعاينة",
  "Monster groups are hidden": "مجموعات الوحوش مخفية",
  "Monster artwork is hidden in this preview": "صور الوحوش مخفية في هذه المعاينة",
  "Farmer assigned": "تم تعيين المزارع",
  "Farmer artwork is hidden in this preview": "صورة المزارع مخفية في هذه المعاينة",

  "Open the library to choose monsters": "افتح المكتبة لاختيار الوحوش",
  "Assign a farmer": "تعيين المزارع",
  "Choose one farmer from the library when editing stage content": "اختر مزارعاً واحداً من المكتبة عند تحرير محتوى المرحلة",
  "Difficulty progression": "تدرّج الصعوبة",
  "Campaign progression": "تقدّم الحملة",
  "Health multiplier": "مضاعف الصحة",
  "Speed multiplier": "مضاعف السرعة",
  "Damage multiplier": "مضاعف الضرر",
  "This panel describes the configured recipe. A final difficulty score is not claimed until the selected roster and its mechanics are evaluated.": "تعرض هذه اللوحة وصفة المرحلة المضبوطة. لا يُعتمد تقييم نهائي للصعوبة قبل تحليل التشكيلة المختارة وآلياتها.",
  "Open character libraries and editor": "فتح مكتبات الشخصيات والمحرر",
  "Open editor to manage and save": "فتح المحرر لإدارة المحتوى وحفظه",
  "Open the actual stage content editor": "فتح محرر محتوى المرحلة الفعلي",
  "Plant and monster libraries, farmer assignment, roster settings, and save controls": "مكتبتا النباتات والوحوش وتعيين المزارع وإعدادات التشكيلة وأدوات الحفظ",
  "Manage the published roster and stage settings.": "إدارة التشكيلة المنشورة وإعدادات المرحلة.",
  "Locked": "مقفلة",
  "Locked until previous stage is published": "مقفلة حتى نشر المرحلة السابقة",
  "Select a stage": "اختر مرحلة",
  "Choose one of the 24 stages from the campaign list.": "اختر واحدة من المراحل الأربع والعشرين من قائمة الحملة.",

  "Stage Management": "إدارة المراحل",
  "24 stages ordered by progress and difficulty. Open a stage to manage its plants, monsters, and farmer.": "24 مرحلة مرتبة حسب التقدم والصعوبة. افتح المرحلة لإدارة نباتاتها ووحوشها ومزارعها.",
  "Refresh list": "تحديث القائمة",
  "A Studio release is currently running. Wait for it to finish, then refresh the list.": "يوجد إصدار للاستديو قيد التنفيذ. انتظر اكتماله ثم حدّث القائمة.",
  "Editing is paused while a Studio release is running.": "تم إيقاف التعديل مؤقتاً أثناء تنفيذ إصدار الاستديو.",
  "Back to Studio": "العودة إلى الاستديو",
  "Published for players": "منشورة للاعبين",
  "Not published": "غير منشورة",
  "Draft or waiting for publication": "مسودة أو بانتظار النشر",
  "Difficulty progresses from 1 to 24": "تتدرج الصعوبة من 1 إلى 24",
  "Loading stages and asset library…": "جارٍ تحميل المراحل ومكتبة الأصول…",
  "Unable to load stage settings.": "تعذر تحميل إعدادات المراحل.",
  "Unable to load the asset library.": "تعذر تحميل مكتبة الأصول.",
  "Unable to read player publication status.": "تعذر قراءة حالة نشر المراحل لدى اللاعبين.",
  "Could not verify the player release status. Green checks and stage publication are disabled until release status is available.": "تعذر التحقق من حالة النشر لدى اللاعبين. ستظل علامات الصح والنشر معطلة حتى تتوفر حالة الإصدار.",
  "No plants added yet.": "لم تتم إضافة نباتات بعد.",
  "No monster groups added yet.": "لم تتم إضافة مجموعات وحوش بعد.",
  "No farmer assigned to this stage.": "لم يتم تعيين مزارع لهذه المرحلة.",
  "Stage plants": "نباتات المرحلة",
  "Stage monsters": "وحوش المرحلة",
  "Stage farmer": "مزارع المرحلة",
  "Manage stage content": "إدارة محتوى المرحلة",
  "Use the existing plant and monster management tools to add, remove, and edit this stage roster.": "استخدم أدوات إدارة النباتات والوحوش الحالية لإضافة عناصر هذه المرحلة وحذفها وتعديلها.",
  "Stage": "المرحلة",
  "Difficulty": "الصعوبة",
  "Published · local changes exist": "منشورة · توجد تعديلات محلية",
  "Waiting for release to complete": "بانتظار اكتمال الإصدار",
  "Draft not published": "مسودة غير منشورة",
  "Checking publication": "جارٍ التحقق من النشر",
  "Publishing…": "جارٍ النشر…",
  "Checking…": "قيد التحقق",
  "Published": "منشورة",
  "Republish stage": "إعادة نشر المرحلة",
  "Publish stage": "نشر المرحلة",
  "Save the stage draft first": "احفظ مسودة المرحلة أولاً",
  "Publish the previous stage first": "انشر المرحلة السابقة أولاً",
  "Assign published plants, monsters, and a farmer before publishing": "يجب تعيين نباتات ووحوش ومزارع منشورة قبل نشر المرحلة",
  "Save the stage draft before collapsing it so edits are not lost.": "احفظ مسودة المرحلة قبل طيّها حتى لا تفقد التعديلات.",
  "Save the open stage draft before switching to another stage.": "احفظ مسودة المرحلة المفتوحة قبل الانتقال إلى مرحلة أخرى.",
  "You must publish the previous stage before this one.": "يجب نشر المرحلة السابقة قبل هذه المرحلة.",
  "Add at least one plant, one monster group, and assign a farmer before publishing.": "أضف نباتاً واحداً على الأقل ومجموعة وحوش واحدة وعيّن مزارعاً قبل النشر.",
  "The stage will be prepared for publication. The release syncs current Studio changes, runs checks and a production build, and may include other changes on the source branch. Continue?": "سيتم تجهيز المرحلة للنشر. سيزامن الإصدار تغييرات الاستديو الحالية ويشغّل الاختبارات والبناء، وقد يشمل تغييرات أخرى على فرع المصدر. هل تريد المتابعة؟",
  "Stage publication checks have started. The green check will appear only after the release reaches the player version.": "بدأت فحوص نشر المرحلة. لن تظهر علامة الصح الخضراء إلا بعد وصول الإصدار إلى نسخة اللاعبين.",
  "Stage publication failed. Check the roster and release settings, then try again.": "تعذر نشر المرحلة. تحقق من محتوى المرحلة وإعدادات الإصدار ثم حاول مجدداً.",
  "Save your stage draft before publishing.": "احفظ مسودة المرحلة قبل النشر.",
  "Stage assets must be published in the asset library before the stage can be published.": "يجب نشر أصول المرحلة في مكتبة الأصول قبل نشر المرحلة.",
  "GitHub release token is not configured.": "رمز نشر GitHub غير مضبوط.",
  "Open the local Studio workspace to publish a stage.": "افتح مساحة الاستديو المحلية لنشر المرحلة.",
  "Refresh the stage list and try again.": "حدّث قائمة المراحل ثم حاول مجدداً.",
  "Stages 1 through 24": "المراحل من 1 إلى 24",
  "The local Battle HUD draft is incomplete. Publication was not started.": "مسودة شاشة المعركة المحلية غير مكتملة. لم يبدأ النشر.",
  "Could not sync the local Battle HUD draft.": "تعذرت مزامنة مسودة شاشة المعركة المحلية.",
  "Could not sync local Studio files. The stage draft remains saved.": "تعذرت مزامنة ملفات الاستديو المحلية. بقيت مسودة المرحلة محفوظة.",
  "Could not start the player release workflow.": "تعذر بدء مسار إصدار التغييرات للاعبين.",
  "Choose a farmer for this stage": "اختر مزارعاً للمرحلة",
  "Selected farmer": "المزارع المختار",
  "Assign a farmer before publishing this stage.": "يجب تعيين مزارع قبل نشر المرحلة.",
  "Import a new farmer": "استيراد مزارع جديد",
  "Manage farmers and their files": "إدارة المزارعين وملفاتهم",
  "A PRIMITIVE 2D FARM DEFENSE ADVENTURE": "مغامرة بدائية للدفاع عن المزرعة",
  "The tribe's garden is the last wall between the monsters and the cave home.": "حديقة القبيلة هي خط الدفاع الأخير بين الوحوش وموطن الكهف.",
  "Saved player balance": "رصيد اللاعب المحفوظ", "COINS": "عملة", "GAME PREFERENCES": "تفضيلات اللعبة", "Saved coins": "العملات المحفوظة",
  "New Game": "لعبة جديدة", "How to Play": "طريقة اللعب", "Settings": "الإعدادات", "Credits": "حقوق اللعبة",
  "5 WAVES": "٥ موجات", "100 MONSTERS": "١٠٠ وحش", "1 FARM TO DEFEND": "مزرعة واحدة للدفاع عنها",
  "A hand-drawn prehistoric world of roots, stone, timber, and wild creatures.": "عالم بدائي مرسوم يدوياً، مليء بالجذور والحجارة والأخشاب والمخلوقات البرية.",
  "Stone age battle arena": "ساحة معركة العصر الحجري",
  "A prehistoric farm-defense battle. Gather mushroom energy, raise living defenders, and keep the tribe's home safe.": "معركة للدفاع عن مزرعة بدائية. اجمع طاقة الفطر، وازرع المدافعين، واحمِ موطن القبيلة.",
  "GAME PREFERENCES": "تفضيلات اللعبة", "Background music": "موسيقى الخلفية", "Sound effects": "المؤثرات الصوتية",
  "Projectile sounds": "أصوات المقذوفات",
  "Adjust each sound channel independently. Changes are saved in this browser and will be used when the next battle starts.": "اضبط مستوى كل قناة صوتية بشكل مستقل. تُحفظ التغييرات في هذا المتصفح وتُطبّق عند بدء المعركة التالية.",
  "Set a slider to 0% to mute that channel. These preferences use the same browser storage keys as the battle audio controls.": "اضبط شريط الصوت على 0% لكتم القناة. تستخدم هذه التفضيلات مفاتيح التخزين نفسها الخاصة بإعدادات صوت المعركة.",
  "Return to Battle": "العودة إلى المعركة", "Main Menu": "القائمة الرئيسية",
  "FIELD GUIDE": "دليل الميدان", "Defend the farmhouse and princess through five increasingly difficult monster waves. The first campaign contains 100 monsters across five waves: 10, 15, 20, 25, and 30 monsters.": "دافع عن المزرعة والأميرة خلال خمس موجات تزداد صعوبة. تضم الحملة الأولى ١٠٠ وحش موزعين على خمس موجات: ١٠، ١٥، ٢٠، ٢٥، و٣٠ وحشاً.",
  "1. Choose your plant": "١. اختر نبتتك", "2. Plant and collect": "٢. ازرع واجمع الموارد", "3. Protect the farmhouse": "٣. احمِ المزرعة",
  "4. Emergency club combat": "٤. القتال بالهراوة في الطوارئ", "Controls": "أدوات التحكم",
  "Monsters stop to eat plants blocking their lane. If they break through, they attack the farmhouse over time. The battle is lost only when farmhouse health reaches zero.": "تتوقف الوحوش لالتهام النباتات التي تسد طريقها. وإذا تجاوزتها، تهاجم المزرعة تدريجياً. تخسر المعركة فقط عندما تصل صحة المزرعة إلى الصفر.",
  "If every defensive plant is destroyed, the caveman can use his club. Planting a new defender successfully ends emergency combat immediately.": "إذا دُمّرت جميع النباتات الدفاعية، يستطيع رجل الكهف استخدام هراوته. وتنتهي حالة القتال الطارئ فور نجاحك في زراعة مدافع جديد.",
  "W A S D or Arrow keys: move the caveman.": "W A S D أو مفاتيح الأسهم: تحريك رجل الكهف.",
  "Space: use the club when emergency combat is active.": "مفتاح المسافة: استخدام الهراوة عند تفعيل القتال الطارئ.",
  "P: pause or open the pause menu.": "P: إيقاف اللعبة مؤقتاً أو فتح قائمة الإيقاف.",
  "Start Game": "ابدأ اللعب", "THE PEOPLE AND TOOLS BEHIND THE FARM": "الأشخاص والأدوات وراء اللعبة",
  "Farm Vs Monsters is an independent game project built around a hand-drawn prehistoric farm-defense adventure.": "Farm Vs Monsters مشروع لعبة مستقل تدور أحداثه في مغامرة مرسومة يدوياً للدفاع عن مزرعة في عصور ما قبل التاريخ.",
  "Game project": "مشروع اللعبة", "Title:": "العنوان:", "Design and development:": "التصميم والتطوير:",
  "Technology": "التقنيات", "Phaser 3 — 2D game framework": "Phaser 3 — إطار ألعاب ثنائية الأبعاد",
  "Next.js and React — web application and menus": "Next.js وReact — تطبيق الويب والقوائم",
  "Art, sound, and contributors": "الرسومات والصوت والمساهمون",
  "Visual assets, animation, sound, and additional contributor credits will be listed here as the final production assets and contributors are approved.": "ستُدرج هنا اعتمادات الرسومات والرسوم المتحركة والأصوات والمساهمين الإضافيين بعد اعتماد أصول الإنتاج النهائية.",
  "Play Game": "العب", "Preparing the farm...": "جارٍ تجهيز المزرعة...",
  "Loading the battlefield and getting the tribe ready.": "جارٍ تحميل ساحة المعركة وتجهيز القبيلة.",
  "The battle could not be started": "تعذّر بدء المعركة", "The game engine failed to initialize.": "تعذّر تشغيل محرك اللعبة.",
  "Try Again": "حاول مجدداً", "Farm Vs Monsters playable battle": "معركة لعبة المزرعة ضد الوحوش", "Retry": "إعادة المحاولة", "Back to Main Menu": "العودة إلى القائمة الرئيسية",

  "The caveman must finish his current action before moving again.": "يجب أن ينهي رجل الكهف حركته الحالية قبل أن يتحرك مجدداً.",
  "Choose a plant card first.": "اختر بطاقة نبتة أولاً.",
  "Choose a plant card first": "اختر بطاقة نبتة أولاً.",
  "The caveman is walking to the selected soil cell...": "رجل الكهف يتجه إلى خلية التربة المختارة...",
  "The caveman is back at his starting position.": "عاد رجل الكهف إلى نقطة انطلاقه.",
  "Planting cancelled: this cell is no longer available.": "أُلغيت الزراعة: هذه الخلية لم تعد متاحة.",
  "Energy is full. Defeat monsters or spend energy before collecting more.": "الطاقة ممتلئة. اهزم الوحوش أو أنفق بعض الطاقة قبل جمع المزيد.",
  "A Monster 01 has joined the raid: quick, but easier to bring down.": "انضم الوحش 01 إلى الهجوم: سريع لكنه أسهل في الهزيمة.",
  "A Monster 01 is approaching: slow, heavily plated, and tough to stop.": "الوحش 01 يقترب: بطيء ومدرع بشدة ويصعب إيقافه.",
  "Mushroom chosen. Select an empty soil plot to produce energy.": "اخترت الفطر. حدد مساحة ترابية فارغة لإنتاج الطاقة.",
  "BATTLE PAUSED": "المعركة متوقفة مؤقتاً", "RESUME": "متابعة", "RESTART": "إعادة البدء", "SETTINGS": "الإعدادات", "MAIN MENU": "القائمة الرئيسية", "BACK TO STAGE": "العودة إلى المرحلة",
  "Energy Mushroom planted! It will produce collectible energy.": "تمت زراعة فطر الطاقة! سينتج طاقة قابلة للجمع.",
  "Plant uprooted. Its full energy cost was refunded; choose any empty soil cell to replant.": "تم اقتلاع النبتة وإعادة كامل تكلفتها من الطاقة. اختر خلية ترابية فارغة لإعادة الزراعة.",
  "Club hit!": "ضربة بالهراوة!", "No monster is close enough for the club.": "لا يوجد وحش قريب بما يكفي لضربه بالهراوة.",
  "VICTORY! The farm is safe.": "انتصار! المزرعة أصبحت آمنة.", "GAME OVER — The monsters reached the final line.": "انتهت اللعبة — وصلت الوحوش إلى خط الدفاع الأخير.",
  "FARM LOST": "خسرت المزرعة", "VICTORY!": "انتصار!", "PLAY AGAIN": "العب مجدداً", "RETRY": "إعادة المحاولة", "CAMPAIGN MAP": "خريطة المراحل",
  "All 5 waves cleared": "تم اجتياز الموجات الخمس", "The caveman is walking to the selected soil cell...": "رجل الكهف يتجه إلى خلية التربة المختارة...",
  "The caveman is back at his starting position.": "عاد رجل الكهف إلى نقطة انطلاقه.",
  "This seed packet is recharging. Wait for it to recover.": "بطاقة البذور قيد إعادة الشحن. انتظر حتى تصبح جاهزة مجدداً.",
  "Prepare your seed packets before entering the battlefield": "جهّز بطاقات البذور قبل دخول ساحة المعركة",
  "BEFORE THE BATTLE": "قبل المعركة",
  "Choose your seed packets": "اختر بطاقات البذور",
  "Build your battle loadout. You can bring up to six plants, and your two starter packets must stay selected.": "جهّز تشكيلتك للمعركة. يمكنك اصطحاب ست نباتات كحد أقصى، ويجب إبقاء بطاقتي البداية ضمن التشكيلة.",
  "YOUR SEED BANK": "بطاقات البذور المختارة",
  "Selected": "محدد",
  "Not selected": "غير محدد",
  "STARTER": "أساسية",
  "Unlock through campaign": "تُفتح عبر الحملة",
  "Tip: bring an attacker, an energy producer, and a mix of support plants.": "نصيحة: اصطحب نباتاً مهاجماً، ونباتاً لإنتاج الطاقة، ومجموعة من نباتات الدعم.",
  "Enter the battlefield": "ادخل ساحة المعركة",
  "Could not save your loadout. Check browser storage and try again.": "تعذر حفظ تشكيلتك. تحقق من مساحة التخزين في المتصفح وحاول مجدداً.",
  "Choose a plant card · Click an empty soil plot to plant · Collect Mushroom energy": "اختر بطاقة نبات · انقر على تربة فارغة للزراعة · اجمع طاقة الفطر",
  "Choose a plant card · Click an empty soil plot to plant · Collect glowing Mushroom energy · WASD / arrows to move · SPACE: emergency club": "اختر بطاقة نبات · انقر على تربة فارغة للزراعة · اجمع طاقة الفطر · تحرك باستخدام WASD أو الأسهم · المسافة: الهراوة للطوارئ"

};

export function translate(value, locale = "ar") {
  if (locale !== "ar" || typeof value !== "string") return value;
  if (value.endsWith(" ENERGY") && Number.isFinite(Number(value.slice(0, -7)))) return value.slice(0, -7) + " طاقة";
  if (value.startsWith("Collected ") && value.endsWith(" mushroom energy!")) {
    return "جمعت " + value.slice(10, -" mushroom energy!".length) + " من طاقة الفطر!";
  }
  if (value.startsWith("Wave ") && value.includes(" cleared. Wave ")) {
    const match = value.match(/^Wave (\d+) cleared\. Wave (\d+) is gathering: (\d+) monsters incoming\.$/);
    if (match) return "اكتملت الموجة " + match[1] + ". الموجة " + match[2] + " قادمة وبها " + match[3] + " وحشاً.";
  }
  if (value.startsWith("The battle is lost") ) return "انتهت المعركة بخسارة المزرعة.";
  return translations[value] || value;
}
const LocaleContext = createContext({ locale: "ar", setLocale: () => {}, t: (v) => translate(v, "ar") });

export function LocaleProvider({ children }) {
  const locale = useSyncExternalStore(
    subscribeToBrowserStorage,
    () => readStorageSnapshot("farmVsMonsters.language", "ar") === "en" ? "en" : "ar",
    () => "ar"
  );
  useEffect(() => { document.documentElement.lang = locale; document.documentElement.dir = locale === "ar" ? "rtl" : "ltr"; }, [locale]);
  const setLocale = (next) => {
    const studioPlaytest = new URLSearchParams(window.location.search).get("studioPlaytest") === "1";
    if (!studioPlaytest) window.localStorage.setItem("farmVsMonsters.language", next);
    window.dispatchEvent(new CustomEvent("farm-language-change", { detail: next }));
  };
  const value = useMemo(() => ({ locale, setLocale, t: (v) => translate(v, locale) }), [locale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  return (
    <button type="button" className="language-toggle" onClick={() => setLocale(locale === "ar" ? "en" : "ar")} aria-label={locale === "ar" ? "Switch language to English" : "تغيير اللغة إلى العربية"}>
      {locale === "ar" ? "English" : "العربية"}
    </button>
  );
}
