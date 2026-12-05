import type { Language } from "./language";
import type { FiscalRegime } from "@/types/businessPlan";
import type { FiscalIssue, FiscalTransitionReason } from "@/utils/tunisianFiscal";

type Text = readonly [string, string];
export const fiscalText = (language: Language, text: Text) => text[language === "ar" ? 1 : 0];

export const fiscalRegimeLabels: Record<FiscalRegime, Text> = {
  auto: ["Auto-entrepreneur", "المبادر الذاتي"],
  forfaitaire: ["BIC · forfaitaire ordinaire", "الأرباح الصناعية والتجارية · النظام التقديري العادي"],
  optionnel: ["BIC · forfaitaire optionnel", "الأرباح الصناعية والتجارية · النظام التقديري الاختياري"],
  reel: ["BIC · réel", "الأرباح الصناعية والتجارية · النظام الحقيقي"],
  bnc_assiette: ["BNC · forfait d’assiette", "أرباح المهن غير التجارية · التقدير الجزافي لقاعدة الضريبة"],
  bnc_reel: ["BNC · réel", "أرباح المهن غير التجارية · النظام الحقيقي"],
  is: ["Société · impôt sur les sociétés", "شركة · الضريبة على الشركات"],
};

export const fiscalIssueLabels: Record<FiscalIssue, Text> = {
  unknownTurnover: ["Chiffre d’affaires à renseigner.", "يرجى إدخال رقم المعاملات."],
  unknownCategory: ["Catégorie BIC ou BNC à confirmer.", "يرجى تأكيد صنف النشاط الجبائي."],
  incompatibleRegime: ["Vérifiez la compatibilité du régime avec la forme juridique et l’activité.", "تحقق من توافق النظام مع الشكل القانوني والنشاط."],
  unknownAutoStart: ["Ancienneté du statut à confirmer. La simulation part de la première année.", "يرجى تأكيد أقدمية الصفة. تبدأ المحاكاة من السنة الأولى."],
  unknownEligibility: ["Éligibilité au forfait ou au statut à confirmer.", "يرجى تأكيد أهلية النظام التقديري أو صفة المبادر الذاتي."],
  incompatibleElection: ["Le changement volontaire saisi ne peut pas être appliqué à cet exercice.", "لا يمكن تطبيق الانتقال الاختياري المدخل على هذه السنة."],
  unknownRural: ["Zone rurale à confirmer. Tarif entier retenu.", "يرجى تأكيد المنطقة الريفية. اعتمد المبلغ الكامل."],
  optionalMargin: ["Marge supérieure à 25 %. Vérifiez la portée du caractère libératoire.", "الهامش يتجاوز 25%. تحقق من نطاق الصبغة التحررية للضريبة."],
  unknownOtherIncome: ["Autres revenus inconnus. Estimation fiscale du projet.", "المداخيل الأخرى غير معروفة. التقدير الجبائي يخص المشروع."],
  unknownFamily: ["Les déductions familiales restent à confirmer.", "يرجى تأكيد الطروحات العائلية."],
  unknownReceipts: ["Recettes TTC manquantes. Seul le minimum connu est provisionné.", "المقابيض باعتبار الأداء غير متوفرة. تم احتساب الحد الأدنى المعروف."],
  estimatedReceipts: ["Encaissements estimés à partir du chiffre d’affaires facturé.", "تم تقدير المقابيض انطلاقًا من رقم المعاملات المفوتر."],
  unknownBncMinimum: ["Minimum BNC du secteur public à vérifier.", "يرجى التحقق من الحد الأدنى المرجعي للقطاع العمومي."],
  unknownDeclaration: ["Année de déclaration d’existence à renseigner.", "يرجى إدخال سنة التصريح بالوجود."],
  estimatedCss: ["CSS future estimée selon le droit commun connu.", "تقدير المساهمة المستقبلية وفق القواعد العامة المعروفة."],
  unknownCss: ["CSS à vérifier pour ce régime ou ce taux d’IS.", "يرجى التحقق من المساهمة التضامنية لهذا النظام أو لهذه النسبة."],
  unknownCompanyRate: ["Taux d’IS à confirmer selon l’activité et l’exercice.", "يرجى تأكيد نسبة الضريبة على الشركات حسب النشاط والسنة."],
  unknownSocial: ["Cotisation personnelle à confirmer.", "يرجى تأكيد الاشتراك الاجتماعي الشخصي."],
  unknownSchedule: ["Barème fiscal ou social indisponible pour cette période.", "جدول الضريبة أو الاشتراكات غير متوفر لهذه الفترة."],
  unknownStart: ["Date d’assujettissement CNSS à préciser. Une année entière est budgétée.", "يرجى تحديد تاريخ الخضوع. تم تقدير سنة كاملة."],
  unknownMinimumBase: ["Assiette du minimum à vérifier.", "يرجى التحقق من قاعدة الحد الأدنى."],
  unknownOptionalPaymentYear: ["Calendrier indicatif. Année de paiement à confirmer.", "الآجال تقديرية. يرجى تأكيد سنة الدفع."],
};

export const fiscalTransitionLabels: Record<FiscalTransitionReason, Text> = {
  autoLimit: ["CA supérieur à 75 000 DT", "رقم المعاملات يتجاوز 75 000 د.ت"],
  autoExpiry: ["Fin de la durée simulée du statut", "انتهاء مدة الصفة في المحاكاة"],
  flatLimit: ["CA supérieur à 100 000 DT", "رقم المعاملات يتجاوز 100 000 د.ت"],
  ineligible: ["Conditions d’éligibilité à vérifier", "يرجى التحقق من شروط الأهلية"],
  voluntary: ["Option volontaire", "اختيار طوعي"],
};

export const fiscalLabels = {
  projection: ["Projection fiscale et sociale", "التقديرات الجبائية والاجتماعية"],
  simulation: ["Simulation prévisionnelle. Les sorties prennent effet dans l’exercice simulé. Vérifiez leur date d’effet légale.", "محاكاة تقديرية. يسري الانتقال في السنة المعنية بالمحاكاة. يرجى التحقق من تاريخ السريان القانوني."],
  year: ["Exercice", "السنة"],
  regime: ["Régime fiscal", "النظام الجبائي"],
  tax: ["Impôt dû", "الضريبة المستوجبة"],
  css: ["Contribution sociale de solidarité", "المساهمة الاجتماعية التضامنية"],
  social: ["Cotisation personnelle", "الاشتراك الاجتماعي الشخصي"],
  fiscalProfit: ["Bénéfice fiscal", "الربح الخاضع للضريبة"],
  taxable: ["Revenu net imposable", "الدخل الصافي الخاضع للضريبة"],
  minimum: ["Minimum d’impôt", "الحد الأدنى للضريبة"],
  accounting: ["Résultat comptable", "النتيجة المحاسبية"],
  gross: ["Impôt brut", "الضريبة الخام"],
  turnover: ["Chiffre d’affaires", "رقم المعاملات"],
  transition: ["Transition simulée", "الانتقال في المحاكاة"],
  cnssProjection: ["Cotisation CNSS prévisionnelle calculée sur la base d’une revalorisation annuelle estimée à {rate} %.", "اشتراكات تقديرية في الضمان الاجتماعي تم احتسابها على أساس زيادة سنوية تقديرية بنسبة {rate}%."],
  cnssUserReference: ["Les montants CNSS 2027 et 2028 proviennent du barème de référence fourni.", "مبالغ الاشتراكات لسنتي 2027 و2028 مأخوذة من الجدول المرجعي المقدم."],
} as const;
