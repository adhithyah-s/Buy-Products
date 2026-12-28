import addressSearch from '../server/address-search.mjs';
import {reserveSearch} from '../server/search-clock.mjs';

export default function handler(req,res){
 return addressSearch(req,res,reserveSearch);
}
