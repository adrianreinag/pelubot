import { Link } from "react-router";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <EmptyState icon={Compass} title="Esta página no existe" action={<Button asChild variant="tonal"><Link to="/">Ir al resumen</Link></Button>}>Puede que el enlace esté mal copiado o que la peluquería se haya eliminado.</EmptyState>;
}
