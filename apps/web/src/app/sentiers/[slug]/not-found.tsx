"use client";

import { useParams } from "next/navigation";

import { TrailDetailClientFallback } from "@/components/trail-detail-client-fallback";

/**
 * Fiche introuvable côté serveur (réponse 404) : soit le slug n'existe pas,
 * soit c'est une trace privée — le serveur, anonyme, ne peut pas la voir. Le
 * repli client la recharge avec le token de l'utilisateur, sinon affiche
 * « Sentier introuvable ».
 */
export default function SentierNotFound() {
  const { slug } = useParams<{ slug: string }>();
  return <TrailDetailClientFallback slug={slug} />;
}
