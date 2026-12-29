/*
 * Bibliothèque d'icônes de l'app : TOUT le code importe ses icônes d'ici, jamais
 * directement de « lucide-react ».
 *
 *   • Dans l'app iPhone : les vrais symboles d'Apple, dessinés par iOS (./symbolesApple.ts).
 *   • Sur le site : des dessins libres au trait fin, choisis pour leur ressembler (./ttp-icons.tsx).
 *     Un seul changement là-bas les met à jour partout.
 *
 * Un export nommé l'emporte sur le même nom venu de `export *` : c'est ce qui fait
 * passer « Receipt », « Mail », « X »… sur nos dessins sans toucher aux pages.
 */
export * from "lucide-react";
export {
  // Une icône de l'app sous le nom que les pages connaissent
  TtpHome as House, TtpHome as Home, TtpHome as LayoutDashboard, TtpChecklist as ListChecks,
  TtpTodo as SquareCheck, TtpTodo as SquareCheckBig, TtpTodo as CheckSquare, TtpTodo as CheckCircle2,
  TtpMail as Mail, TtpMessages as MessageSquare, TtpMessages as MessageCircle, TtpCollabs as Milestone,
  TtpCollabs as Handshake, TtpPlanning as CalendarDays, TtpPlanning as Calendar, TtpDeadline as Hourglass,
  TtpPerson as Users, TtpPerson as UsersRound, TtpUser as User, TtpUser as UserRound, TtpScouting as UserPlus,
  TtpEngagement as Heart, TtpMediakit as Image, TtpMediakit as ImageIcon, TtpTag as Tag, TtpCamera as Camera,
  TtpSourcing as Radar, TtpSourcing as Binoculars, TtpSend as Send, TtpBuilding as Building2,
  TtpPhone as Phone, TtpBrief as FileText, TtpBrief as File, TtpContract as ScrollText, TtpGift as Gift,
  TtpReport as FileChartColumn, TtpIdea as Lightbulb, TtpMission as Flag, TtpPackage as Package,
  TtpNote as StickyNote, TtpTrophy as Trophy, TtpInvoice as Receipt, TtpInvoice as ReceiptText,
  TtpBell as Bell, TtpGains as Wallet, TtpStats as BarChart3, TtpStats as ChartColumn,
  TtpStats as FileBarChart, TtpTarget as Target, TtpSpark as Sparkles, TtpSpark as Sparkle,
  TtpHistory as History, TtpFiles as Files, TtpFolder as FolderOpen, TtpFolder as Folder,
  TtpTemplate as LayoutTemplate, TtpKey as KeyRound, TtpLock as Lock, TtpSettings as Settings,
  TtpSettings as Settings2, TtpGuide as BookOpen, TtpClock as Clock, TtpAlert as AlertTriangle,
  TtpAlert as TriangleAlert, TtpStar as Star, TtpTrash as Trash2, TtpTrash as Trash, CircleHelp as HelpCircle,
  GalleryHorizontal as GalleryHorizontalEnd,
  // Même nom des deux côtés
  Inbox, MailOpen, Store, CalendarClock, HeartPulse, Contact, AlarmClock, Bot, SlidersHorizontal, Copy, Pencil,
  PencilLine, PenLine, FilePen, NotebookPen, Eye, EyeOff, Download, FileDown, Upload, LogOut, Columns3,
  Columns2, LayoutGrid, PanelsTopLeft, Save, Share, Share2, Smartphone, BellRing, Moon, Sun, Sunrise,
  ShieldCheck, Shield, ShieldAlert, CircleAlert, MessageSquarePlus, MessageSquareText, MessagesSquare,
  Clapperboard, Archive, Info, CircleCheck, XCircle, Globe, Keyboard, PanelLeftOpen, PanelLeftClose, Layers,
  Unplug, Ban, CircleSlash, Film, Gauge, SquarePlus, Reply, Forward, Video, ImagePlus, Palette, WifiOff,
  FileSignature, BriefcaseBusiness, Calculator, Table2, Languages, SquareArrowRight, ExternalLink, Timer,
  BadgeCheck, Play, MousePointerClick, Monitor, Laptop, Scissors, Bug, SmilePlus, GalleryHorizontal,
  CircleHelp, Landmark, Crown, CalendarRange, CalendarHeart, Compass, Mic, Music2, MonitorPlay, ImageOff,
  Megaphone, Rows3, CircleDot, Wand2, PiggyBank, Bookmark, Flame, PhoneOutgoing, BookUser, Banknote, MapPin, Cake,
  PawPrint, Dumbbell,
  // Les signes sans corps
  X, Check, Plus, Minus, ChevronRight, ChevronDown, ChevronLeft, ChevronUp, ChevronsUpDown, ArrowUpRight,
  ArrowLeft, ArrowRight, ArrowUp, ArrowDown, ArrowDownLeft, ArrowLeftRight, RefreshCw, RotateCcw, RotateCw,
  Repeat, Undo2, Search, SearchCheck, List, ListFilter, AlignLeft, Type, Hash, AtSign, Link2, Unlink,
  Paperclip, TrendingUp, TrendingDown, Activity, Maximize2, MoreHorizontal, Euro, Percent, Code2, Circle,
  CircleDashed, LoaderCircle, CheckCheck, Menu,
  // Étoile en contour : retirer des favoris
  EtoileVide as StarOff,
} from "./ttp-icons";
