# عقد بيانات حركات Atlas

هذا المستند يصف **العقد الفعلي الحالي** بين محلّل Atlas ومحرر Studio وPhaser Runtime. لا يعرّف صيغة استيراد جديدة، ولا يغيّر JSON الأصلي الذي يرفعه المستخدم.

## 1. مصدر الحقيقة

بعد نجاح `parseAtlasImport`، تُحفظ بيانات الحركة المعيارية على سجل الأصل في:

- `atlasFrames`: جدول الإطارات وبيانات القصّ/المحاذاة.
- `atlasAnimations`: تعريفات الحركات المستقلة وترتيب مراجع الإطارات.
- `atlasFrameConfig`: الإعدادات العامة، وأهمها `fps`.
- `atlasAnimationMetadataPath`: مسار JSON الأصلي الذي تم استيراده، إن وجد.

لا يُحفظ `timeline` أو `ranges` في سجل الأصل. هذان تمثيلان خاصان بواجهة التحرير القديمة، ولا يجوز اعتبارهما صيغة Runtime.

## 2. شكل atlasFrames

كل عنصر في `atlasFrames` كائن مستقل، وأهم حقوله:

| الحقل | المعنى |
|---|---|
| `name` | اسم الإطار المستقر، وهو مرجع الحركة المفضّل |
| `index` | موضع الإطار في جدول Atlas الأصلي |
| `x`, `y`, `width`, `height` | مستطيل القص داخل صورة Atlas |
| `sourceSize`, `spriteSourceSize`, `pivot` | بيانات TexturePacker عند وجودها |
| `rotated`, `trimmed` | أعلام صيغة Atlas |
| `logicalWidth`, `logicalHeight`, `offsetX`, `offsetY` | أبعاد/إزاحة الإطار المنطقي في Custom Trimmed Atlas |

لا تعني إزالة مرجع إطار من حركة حذف سجل الإطار من `atlasFrames`.

## 3. شكل atlasAnimations

`atlasAnimations` كائن مفهرس باسم الحركة. كل حركة مستقلة ولا تعتمد على موضعها داخل حركة أخرى:

```js
{
  idle: {
    name: "idle",
    frames: [
      { frame: "stand-0" },
      { frame: "stand-1", durationMs: 120 },
      { frame: "stand-0" }
    ],
    fps: 10,
    loop: true
  },
  attack: {
    name: "attack",
    frames: [
      { frame: "attack-0", durationMs: 80 },
      { frame: "attack-1", durationMs: 95 },
      { frame: "recovery-0", durationMs: 170 }
    ],
    frameDurationsMs: [80, 95, 170],
    fps: 12,
    loop: false
  }
}
```

### الحقول

- **مفتاح الحركة:** الاسم المستقر للحركة. من 1 إلى 80 حرفاً، بلا محارف تحكم.
- **`name`**: اسم وصفي اختياري داخل التعريف؛ مفتاح الكائن هو هوية الحركة.
- **`frames`**: مصفوفة مرتبة وغير فارغة من مراجع الإطارات. الترتيب والتكرار جزء من البيانات.
- **`fps`**: عدد إطارات في الثانية، أكبر من صفر وحتى 60.
- **`loop`**: قيمة Boolean اختيارية. إذا غابت، تبقى غائبة ولا يجوز للمحرر اختراع قيمة عند تعديل حقول أخرى.
- **`frameDurationsMs`**: مصفوفة اختيارية بطول `frames` تماماً. كل قيمة بين 16 و2000 ms.
- **`durationMs` داخل مرجع إطار**: مدة اختيارية لهذا الموضع تحديداً، بين 16 و2000 ms، ولها أولوية Runtime على القيمة المقابلة في `frameDurationsMs`.

### مراجع الإطارات المقبولة

يقبل المحلّل والتحقق الحالي الأشكال التالية:

1. اسم الإطار كنص: `"stand-0"`.
2. مرجع معياري: `{ frame: "stand-0", durationMs: 100 }`.
3. مرجع قديم بالاسم: `{ name: "stand-0" }`.
4. مرجع رقمي إلى موضع في `atlasFrames`: `0` أو `{ index: 0 }`.

**صيغة التحرير المفضّلة هي `{ frame: frame.name }`** لأن اسم الإطار ثابت عند إعادة ترتيب جدول Atlas. الأشكال الأخرى توافقية ولا ينبغي أن تسبب فشل Runtime إذا اجتازت التحقق.

## 4. ثوابت لا يجوز للمحرر كسرها

1. الحركة تحتوي إطاراً واحداً على الأقل؛ الحركة الفارغة لا تُحفظ.
2. كل مرجع يجب أن يشير إلى إطار موجود.
3. تكرار الإطار داخل الحركة مسموح ويُحفظ كما هو.
4. استخدام الإطار نفسه في حركتين أو أكثر مسموح.
5. حذف حركة يحذف تعريف الحركة ومراجعها فقط، ولا يحذف بيانات Atlas.
6. لا يُعاد ترتيب الإطارات تلقائياً ولا تُدمج المراجع المتكررة.
7. تعديل مدة إطار يجب أن يحافظ على محاذاة `frameDurationsMs` مع ترتيب `frames`.
8. خصائص الحركة غير المعروفة تبقى محفوظة عند تعديل إعداد معروف؛ لا تسقط بصمت.
9. بيانات المصدر الأصلية لا تُعدّل عند تعديل تعريف Runtime.

## 5. قواعد المدة والتوقيت

زمن بداية الموضع `i` هو مجموع مدد المواضع السابقة:

```text
startMs(i) = sum(durationMs(j), j = 0 .. i-1)
```

تُستخدم مدة المرجع أولاً، ثم `frameDurationsMs[i]`، ثم المدة المشتقة من `fps` عند غياب المدة الفردية. لا تستخدم `frameIndex / fps` لحساب توقيت cue عندما توجد مدد فردية.

## 6. حدود التحقق الحالية

| العنصر | القيد |
|---|---|
| عدد إطارات Atlas | 1 إلى 100 |
| عدد إطارات الحركة | 1 على الأقل |
| اسم الحركة | 1 إلى 80 حرفاً بلا محارف تحكم |
| FPS الحركة / Atlas | أكبر من 0 وحتى 60 في عقد التحقق |
| مدة الإطار الفردية | 16 إلى 2000 ms |
| طول `frameDurationsMs` | يساوي عدد مراجع `frames` تماماً |
| `loop` | Boolean إذا تم توفيره |
| مراجع الإطارات | جميعها موجودة داخل `atlasFrames` |

## 7. مسار الاستهلاك

1. `atlasImporter.mjs` يقرأ TexturePacker/Phaser/Sprite Sheet/Custom Trimmed Atlas ويُنتج `frames` و`animations`.
2. API الحفظ يتحقق من البيانات عبر `validateAtlasStudioData` ثم يحفظ `atlasFrames` و`atlasAnimations` و`atlasFrameConfig`.
3. `atlasAnimationEditor.mjs` يوفّر عمليات التحرير على نسخة immutable من `atlasAnimations`.
4. `atlasRuntime.mjs` يحوّل تعريف الحركة إلى Phaser Animation Definition.
5. `BattleScene` يسجّل التعريفات ويشغّلها عبر Phaser Animation Manager.

## 8. Fixtures والاختبارات المرجعية

- `web/tests/fixtures/atlas-animation-contract.mjs`: عينات ممثلة لبنية TexturePacker وCustom Trimmed Atlas المدعومة فعلياً. هذه fixtures مرجعية اصطناعية وليست ادعاءً بأنها ملفات إنتاج قديمة أصلية.
- `web/tests/atlas-animation-editor-contract.test.mjs`: اختبار parser والتحقق والتوافق مع Phaser.
- `web/tests/atlas-animation-editor.test.mjs`: اختبار عدم تغيير المصدر، وتكرار/مشاركة المراجع، والحذف والنقل والنسخ وUndo/Redo.
- `web/tests/atlas-runtime-integration.test.mjs`: اختبار توصيل المحلّل وRuntime والكتالوج وحفظ الإصدارات.

أي تغيير لاحق للعقد يجب أن يحدّث هذا المستند والـfixtures والاختبارات في Commit واحد، ولا يغيّر صيغة المصدر الأصلية بصمت.
