حزمة القذائف – الاستيراد إلى مكتبة Studio

1) ضع هذا الملف في جذر المشروع H:\FarmVsMonsters باسم projectile-pack-ready.zip.
2) افتح PowerShell في جذر المشروع ونفّذ:

Expand-Archive -LiteralPath .\projectile-pack-ready.zip -DestinationPath .\web -Force
Set-Location .\web
node .\projectile-pack\import.mjs

سيضيف السكربت القذائف الـ90 وصورها ومؤثرات الإطلاق والإصابة إلى سجل Studio المحلي.
القذائف التي لها معرّف موجود مسبقاً أو محجوز في سجل الحذف يتم تخطيها دون استبدالها.
ينشئ السكربت نسخة احتياطية باسم registry-backup.json داخل مجلد الحزمة قبل أول كتابة.
بعد الاستيراد افتح محرر نبتة أو وحش، ثم اختر القذيفة من «اختر قذيفة محفوظة لتطبيقها مباشرة».
