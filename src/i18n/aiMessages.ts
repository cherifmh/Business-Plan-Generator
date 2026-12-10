import type { Language } from "./language";
import { normalizeAIError, type AIErrorCode, type AIProviderId } from "@/lib/ai/types";

const errors = {
  sdk: ["Impossible de charger Puter.js. Vérifiez votre connexion puis réessayez.", "تعذّر تحميل Puter.js. تحقّق من اتصالك ثم أعد المحاولة."],
  auth: ["Connectez-vous à Puter pour poursuivre.", "سجّل الدخول إلى Puter للمتابعة."],
  popup: ["Autorisez la fenêtre surgissante de connexion à Puter puis réessayez.", "اسمح بفتح نافذة تسجيل الدخول إلى Puter ثم أعد المحاولة."],
  cancel: ["La demande a été annulée.", "أُلغي الطلب."],
  expired: ["La session Puter a expiré. Reconnectez-vous.", "انتهت جلسة Puter. أعد تسجيل الدخول."],
  quota: ["La limite d’utilisation du fournisseur est atteinte.", "تم بلوغ حدّ الاستخدام لدى المزوّد."],
  credits: ["Puter signale des crédits insuffisants pour cette demande. Vérifiez le compte ou utilisez une variante gratuite.", "أبلغ Puter عن عدم كفاية الرصيد لهذا الطلب. تحقّق من الحساب أو استعمل نسخة مجانية."],
  plan: ["Le fournisseur signale une restriction de forfait ou de facturation. Vérifiez les conditions du modèle dans votre compte.", "أبلغ المزوّد عن قيد في الاشتراك أو الفوترة. تحقّق من شروط النموذج في حسابك."],
  upstreamRate: ["Le modèle gratuit est temporairement saturé chez le fournisseur. Réessayez ou changez de variante.", "بلغ النموذج المجاني حدّه المؤقت لدى المزوّد. أعد المحاولة لاحقاً أو اختر نسخة أخرى."],
  account: ["L’accès est restreint pour ce compte ou cette clé. Vérifiez les autorisations auprès du fournisseur.", "الوصول مقيّد لهذا الحساب أو المفتاح. تحقّق من الصلاحيات لدى المزوّد."],
  parameters: ["Le fournisseur a refusé les paramètres de la requête. Testez le modèle sélectionné dans les paramètres IA.", "رفض المزوّد إعدادات الطلب. اختبر النموذج المحدّد في إعدادات الذكاء الاصطناعي."],
  unavailable: ["Le service du fournisseur est momentanément indisponible. Réessayez plus tard.", "خدمة المزوّد غير متاحة مؤقتاً. أعد المحاولة لاحقاً."],
  model: ["Aucun modèle compatible n’est disponible pour cette configuration.", "لا يتوفّر نموذج متوافق مع هذا الإعداد."],
  key: ["Vérifiez la clé API dans les paramètres IA.", "تحقّق من مفتاح API في إعدادات الذكاء الاصطناعي."],
  timeout: ["Le fournisseur n’a pas répondu dans le délai prévu.", "لم يردّ المزوّد في الأجل المحدّد."],
  empty: ["Le fournisseur n’a retourné aucun texte.", "لم يُرجع المزوّد أي نص."],
  truncated: ["Le fournisseur a interrompu le texte avant la fin.", "توقّف المزوّد قبل إكمال النص."],
  format: ["La réponse du fournisseur est illisible dans le format attendu.", "تعذّر قراءة ردّ المزوّد بالصيغة المطلوبة."],
  validation: ["La proposition contient un écart avec les faits du dossier ou les règles de la rubrique. Votre texte est conservé.", "تتضمّن الصياغة اختلافاً عن معطيات الملف أو ضوابط القسم. حُفظ نصّك."],
  missing: ["Complétez les informations nécessaires à cette rubrique.", "أكمل المعلومات اللازمة لهذا القسم."],
  network: ["La connexion au fournisseur a échoué. Vérifiez votre connexion.", "تعذّر الاتصال بالمزوّد. تحقّق من اتصالك."],
  refusal: ["Le fournisseur a refusé cette demande.", "رفض المزوّد هذا الطلب."],
  changed: ["La configuration a changé. Rouvrez la demande pour vérifier le fournisseur.", "تغيّر الإعداد. افتح الطلب من جديد للتحقّق من المزوّد."],
  consent: ["Autorisez l’envoi depuis la fenêtre de rédaction.", "وافق على الإرسال من نافذة الصياغة."],
  localQuality: ["Pour cette rubrique, privilégiez la rédaction manuelle ou un fournisseur conversationnel. Le petit modèle local peut échouer à suivre les consignes et les contrôles chiffrés.", "لهذا القسم، اختر الصياغة اليدوية أو مزوّداً حوارياً. قد يتعذّر على النموذج المحلي الصغير اتباع التعليمات والضوابط الرقمية."],
  unknown: ["Le fournisseur a renvoyé une erreur non identifiée. Vous pouvez tester sa connexion dans les paramètres IA.", "أرجع المزوّد خطأً غير معروف. يمكنك اختبار اتصاله في إعدادات الذكاء الاصطناعي."],
} as const satisfies Record<AIErrorCode, readonly [string, string]>;

const copy = {
  load: ["Charger Puter.js", "تحميل Puter.js"],
  loading: ["Chargement de Puter.js…", "جارٍ تحميل Puter.js…"],
  signIn: ["Se connecter à Puter", "تسجيل الدخول إلى Puter"],
  signingIn: ["Connexion en cours…", "جارٍ تسجيل الدخول…"],
  signedIn: ["Connecté à Puter", "متصل بـ Puter"],
  loadHelp: ["Connexion gratuite via votre compte Puter (soumise aux limites des modèles gratuits, sans clé API développeur).", "اتصال مجاني عبر حساب Puter الخاص بك (خاضع لحدود النماذج المجانية، دون مفتاح مطوّر)."],
  signInCancelled: ["La connexion à Puter a été annulée.", "أُلغي تسجيل الدخول إلى Puter."],
  test: ["Tester la connexion", "اختبار الاتصال"],
  testing: ["Test de génération en cours…", "جارٍ اختبار توليد النص…"],
  tested: ["Réponse textuelle reçue", "تم تلقّي ردّ نصي"],
  testHelp: ["Le test vérifie une génération réelle courte avec le fournisseur et les paramètres affichés. Il peut consommer un appel de quota.", "يتحقّق الاختبار من توليد نصي فعلي قصير بالمزوّد والإعدادات المعروضة، وقد يستهلك طلباً من الحصّة."],
  saveFirst: ["Enregistrez la configuration pour la conserver entre vos sessions.", "احفظ الإعداد لتثبيته بين الجلسات."],
  transmittedFacts: ["Données transmises pour cette proposition", "المعطيات المرسلة لهذا الاقتراح"],
  truncatedNotice: ["La réponse a atteint la limite de longueur et peut être incomplète.", "بلغ الردّ حدّ الطول الأقصى وقد يكون غير مكتمل."],
  puterModel: ["Modèle gratuit Puter", "نموذج Puter المجاني"],
  puterAuto: ["Automatique (modèles gratuits)", "تلقائي (نماذج مجانية)"],
  puterDescription: ["Accès sans clé API développeur via votre session Puter. Le mode automatique peut essayer une autre variante gratuite. En mode manuel, Puter utilise le modèle choisi.", "نفاذ دون مفتاح مطوّر عبر جلسة Puter. يمكن للوضع التلقائي تجربة نسخة مجانية أخرى. في الوضع اليدوي، يستخدم Puter النموذج المختار."],
  groqDescription: ["Sélection dynamique sur les modèles textuels qualifiés (GPT-OSS 120B / 20B et Qwen 3.8 expérimental) accessibles avec votre clé.", "اختيار ديناميكي من النماذج النصية المؤهّلة المتاحة لمفتاحك."],
  geminiDescription: ["Sélection dynamique sur Gemini 4 Hydrogen, Gemini 3.8 Flash et Gemini 3.5 Flash-Lite selon les modèles actifs sur votre clé.", "اختيار ديناميكي من نماذج Gemini المؤهّلة والفعّالة لمفتاحك."],
  refreshModels: ["Actualiser les modèles", "تحديث النماذج"],
  refreshingModels: ["Actualisation…", "جارٍ التحديث…"],
  modelsUpdated: ["Catalogue actualisé ({0} modèle(s))", "تم تحديث القائمة ({0} نموذجاً)"],
  clearKey: ["Supprimer la clé", "حذف المفتاح"],
  allowFallback: ["Autoriser le repli vers un autre fournisseur déjà configuré en cas de quota ou d’indisponibilité", "السماح بالانتقال تلقائياً إلى مزوّد آخر مهيّأ عند بلوغ الحدّ أو تعذّر الخدمة"],
  allowFallbackHelp: ["Le basculement n’a lieu que vers un fournisseur gratuit ou déjà autorisé avec vos propres clés, jamais vers une offre payante sans accord.", "لا يتم الانتقال إلا إلى مزوّد مجاني أو مهيّأ بمفاتيحك وموافق عليه، دون أي استهلاك مدفوع غير موافق عليه."],
  generatedBy: ["Généré par {0}", "تم التوليد بواسطة {0}"],
  fallbackNotice: ["repli automatique activé", "تم تفعيل المسار الاحتياطي"],
  lastVerified: ["Vérifié : {0}", "تاريخ التحقّق: {0}"],
} as const;

export function aiText(language: Language, key: keyof typeof copy, ...args: (string | number)[]) {
  const template = copy[key][language === "ar" ? 1 : 0];
  return args.length ? template.replace(/\{(\d+)\}/gu, (_, idx: string) => String(args[Number(idx)])) : template;
}

export function aiErrorText(language: Language, error: unknown, provider?: AIProviderId) {
  const issue = normalizeAIError(error, provider);
  const summary = issue.code === "validation" && language === "fr" && issue.message !== issue.code ? issue.message
    : errors[issue.code][language === "ar" ? 1 : 0];
  return issue.diagnostic ? summary + " (" + issue.diagnostic + ")" : summary;
}
